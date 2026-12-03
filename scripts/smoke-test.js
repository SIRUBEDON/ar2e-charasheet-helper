const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function collectJsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || /^\.round\d+-handoff$/.test(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(fullPath, out);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(fullPath);
    }
  }
  return out;
}

function checkSyntax() {
  for (const file of collectJsFiles(root)) {
    new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file });
  }
}

function loadContentApi(overrides = {}) {
  let idCounter = 0;
  const fakeDocument = {
    readyState: 'complete',
    querySelector() {
      return null;
    },
    addEventListener() {},
    createElement(tagName) {
      return {
        tagName: String(tagName).toUpperCase(),
        value: '',
        textContent: '',
        options: [],
        appendChild(child) {
          this.options.push(child);
        }
      };
    }
  };

  const fakeWindow = {
    document: fakeDocument,
    location: { search: '' },
    addEventListener() {}
  };

  const context = {
    console,
    document: fakeDocument,
    window: fakeWindow,
    URLSearchParams,
    Event,
    setTimeout,
    clearTimeout,
    crypto: {
      randomUUID() {
        return `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`;
      }
    },
    localStorage: {
      getItem() {
        return null;
      },
      setItem() {}
    }
  };
  Object.assign(context, overrides);
  vm.createContext(context);
  require('./content-loader').evaluate(context, root);
  assert.ok(context.window.YTAR2EEquipmentHelper, 'public API should be exposed');
  return context.window.YTAR2EEquipmentHelper;
}

async function checkDataSafety() {
  const writes = [];
  const storage = { getItem() { throw new Error('read failed'); }, setItem(...args) { writes.push(args); } };
  let api = loadContentApi({ localStorage: storage });
  await assert.rejects(api.__test.loadInitialDocument('equipment'), /保存データ/);
  assert.strictEqual(writes.length, 0, 'read errors must never initialize storage');
  storage.getItem = () => JSON.stringify({ schemaVersion: 999, equipment: [] });
  await assert.rejects(api.__test.loadInitialDocument('equipment'), /保護/);
  assert.strictEqual(writes.length, 0, 'future schemas must remain untouched');
  for (const [normalize, key] of [[api.__test.normalizeDocument, 'equipment'], [api.__test.normalizeSkillDocument, 'skills'], [api.__test.normalizeItemDocument, 'items']]) {
    assert.throws(() => normalize({ schemaVersion: 1 }), /配列/);
    assert.equal(normalize({ schemaVersion: 1, [key]: [] }).document[key].length, 0);
  }
  assert.equal(api.__test.normalizeItemDocument({ schemaVersion: 2, items: [{ name: 'Bad', kind: 'typo' }] }).document.items[0].kind, 'item');
  await assert.rejects(api.__test.replaceDocumentFromInput('equipment', { schemaVersion: 2, skills: [] }, 'wrong', false), /種類/);
  storage.setItem = key => { if (key.includes('backup')) throw new Error('quota'); };
  api.__test.setEquipmentForTest([{ id: 'keep', name: 'Keep', slots: ['HandR'] }]);
  await assert.rejects(api.__test.replaceDocumentFromInput('equipment', { schemaVersion: 2, equipment: [] }, 'replacement', true), /バックアップ/);
  assert.strictEqual(api.__test.state.equipment[0].name, 'Keep');
  assert.strictEqual(api.__test.toInteger('1,500'), 1500);
  assert.strictEqual(api.__test.toInteger('１０'), 10);
  assert.strictEqual(api.__test.toInteger('30G'), 30);
  const legacy = api.__test.normalizeDocument({ schemaVersion: 1, equipment: [{ name: 'Legacy', equipmentLevel: 4, area: 'Test Area', slots: ['HandR'] }] }).document.equipment[0];
  assert.equal(legacy.equipLevel, 4);
  assert.equal(legacy.region, 'Test Area');
  assert.equal(api.__test.normalizeDocument({ schemaVersion: 2, equipment: [{ name: 'Bad slot', slots: ['typo'] }] }).document.equipment[0].slots.length, 0);
  assert.equal(api.__test.normalizeItemDocument({ schemaVersion: 2, items: [{ name: 'Bad mode', storage: { mode: 'typo' } }] }).document.items[0].storage.mode, 'none');
  const dangling = api.__test.normalizeItemDocument({ schemaVersion: 2, items: [], presets: [{ name: 'Missing', itemIds: ['absent'] }] });
  assert.equal(dangling.document.presets[0].itemIds.length, 1);
  storage.setItem = (key, value) => {
    if (key === api.__test.STORAGE_KEYS.equipment && JSON.parse(value).equipment.length === 0) throw new Error('write failed');
  };
  await assert.rejects(api.__test.replaceDocumentFromInput('equipment', { schemaVersion: 2, equipment: [] }, 'replacement', true), /変更を中止/);
  assert.equal(api.__test.state.equipment[0].name, 'Keep');

  const field = makeFakeField();
  field.value = 'URL:https://example.test:80\n\n:見出し\n荷物 @[1*20]\n小物 @[0.5]';
  const doc = makeFakeDocument({ items: field });
  const rows = api.__test.readOwnedItemsFromSheet(doc);
  assert.strictEqual(api.__test.serializeYutorizeInventoryRows(rows), field.value, 'unchanged inventory must round trip byte for byte');
}

function makeFakeField() {
  return {
    value: '',
    events: [],
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  };
}

function makeFakeSelect(optionValues = []) {
  return {
    value: '',
    events: [],
    options: optionValues.map(value => ({ value, textContent: value })),
    appendChild(option) {
      this.options.push(option);
    },
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  };
}

function makeFakeDocument(fields) {
  const getEntries = name => {
    const value = fields[name];
    if (Array.isArray(value)) return value;
    return value ? [value] : [];
  };
  return {
    forms: fields.__forms || {},
    querySelector(selector) {
      const exact = selector.match(/^\[name="(.+)"\]$/);
      if (exact) return getEntries(exact[1])[0] || null;
      return null;
    },
    querySelectorAll(selector) {
      const exact = selector.match(/^\[name="(.+)"\]$/);
      if (exact) {
        return getEntries(exact[1]).map(field => {
          field.name = exact[1];
          return field;
        });
      }
      if (selector === '[name^="skill"][name$="Name"]') {
        return Object.entries(fields)
          .filter(([name]) => /^skill[0-9]+Name$/.test(name))
          .map(([name, field]) => {
            field.name = name;
            return field;
          });
      }
      return [];
    },
    getElementsByName(name) {
      return getEntries(name).map(field => {
        field.name = name;
        return field;
      });
    },
    getElementById() {
      return null;
    }
  };
}

function checkPureLogic() {
  const api = loadContentApi();
  assert.equal(api.__test.mergeImportDocuments('equipment', [], { schemaVersion: 2, equipment: [] }, true).document.equipment.length, 0);
  assert.equal(api.__test.createDuplicateRemovalPlan('equipment', { schemaVersion: 2, equipment: [] }).count, 0);
  const normalized = api.normalizeDocumentWithWarnings({
    schemaVersion: 1,
    equipment: [
      {
        id: 'weapon-1',
        name: 'テスト魔道銃',
        slots: ['HandR', 'BadSlot', 'HandL', 'HandR'],
        weight: '5.8',
        acc: '-1',
        atk: '9',
        eva: '',
        def: null,
        mdef: 'nope',
        ini: 2,
        move: -1,
        price: '240',
        range: '30m',
        type: '魔道銃',
        usage: '片',
        magicItem: 'はい',
        classRestriction: 'ウォーリア',
        note: 'note',
        effect: 'effect'
      }
    ]
  });

  assert.strictEqual(normalized.document.schemaVersion, 2);
  assert.strictEqual(normalized.document.equipment[0].weight, 5);
  assert.strictEqual(normalized.document.equipment[0].acc, -1);
  assert.strictEqual(normalized.document.equipment[0].mdef, 0);
  assert.strictEqual(normalized.document.equipment[0].price, 240);
  assert.strictEqual(normalized.document.equipment[0].type, '魔導銃');
  assert.strictEqual(normalized.document.equipment[0].classRestriction, 'ウォーリア');
  assert.strictEqual(normalized.document.equipment[0].magicItem, true);
  assert.deepStrictEqual(Array.from(normalized.document.equipment[0].slots), ['HandR', 'HandL']);
  assert.ok(normalized.document.equipment[0].createdAt);
  assert.ok(normalized.document.equipment[0].updatedAt);
  assert.ok(normalized.warnings.some(line => line.includes('BadSlot')));

  const oldStyle = api.normalizeDocumentWithWarnings(JSON.stringify([
    {
      name: '旧形式ソード',
      slots: ['HandR'],
      weight: '2',
      range: 'invalid-range',
      type: '長剣'
    }
  ]));
  assert.strictEqual(oldStyle.document.equipment[0].range, 'invalid-range');
  assert.ok(oldStyle.warnings.some(line => line.includes('旧形式')));
  const v1Equipment = api.normalizeDocumentWithWarnings({
    schemaVersion: 1,
    equipment: [{ name: 'v1装備', slots: ['HandR'], type: '長剣' }]
  });
  assert.strictEqual(v1Equipment.document.schemaVersion, 2);
  assert.strictEqual(v1Equipment.document.equipment[0].magicItem, false);
  const v2Equipment = api.normalizeDocumentWithWarnings({
    schemaVersion: 2,
    equipment: [{ name: 'v2装備', slots: ['HandR'], type: '長剣', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' }]
  });
  assert.strictEqual(v2Equipment.document.equipment[0].createdAt, '2026-01-01T00:00:00.000Z');
  assert.throws(() => api.normalizeDocumentWithWarnings({ nope: [] }), /equipment/);

  const equipment = api.normalizeDocument({
    schemaVersion: 1,
    equipment: [
      { name: 'サンプル片手武器A', slots: ['HandR', 'HandL'], type: '長剣', usage: '片', note: '標準' },
      { name: 'テスト用片手剣', slots: ['HandR'], type: '両手剣', usage: '片' },
      { name: 'サンプル胴防具A', slots: ['Body'], type: '防具', usage: '胴部', note: '軽装' }
    ]
  }).equipment;
  assert.strictEqual(api.filterEquipment(equipment, '長剣', 'HandR').length, 1);
  assert.strictEqual(api.filterEquipment(equipment, '長剣', 'HandEither').length, 1);
  assert.strictEqual(api.filterEquipment(equipment, '胴防具', 'all').length, 1);
  assert.strictEqual(api.filterEquipment(equipment, '胴防具', 'HandR').length, 0);
  assert.strictEqual(api.filterEquipment(equipment, '軽装', 'Body')[0].name, 'サンプル胴防具A');
  assert.strictEqual(api.filterEquipment(equipment, 'てすと用片手剣', 'all')[0].name, 'テスト用片手剣');

  api.__test.setEquipmentForTest([
    { id: 'export-eq-a', name: '輸出対象ソード', slots: ['HandR'], type: '長剣', price: 100 },
    { id: 'export-eq-b', name: '輸出対象シールド', slots: ['HandL'], type: '盾', price: 200 },
    { id: 'export-eq-c', name: '対象外ローブ', slots: ['Body'], type: '防具', price: 300 }
  ]);
  api.__test.state.searchQuery = '輸出対象';
  const filteredEquipmentExport = api.__test.exportDocumentForKind('equipment', 'filtered');
  assert.strictEqual(filteredEquipmentExport.equipment.length, 2);
  assert.ok(filteredEquipmentExport.equipment.every(entry => entry.name.includes('輸出対象')));

  const normalizedSkills = api.normalizeSkillDocumentWithWarnings({
    schemaVersion: 1,
    skills: [
      {
        id: 'skill-1',
        name: 'テストスキル',
        slMax: '',
        timing: 'メジャー',
        roll: '命中判定',
        target: '単体',
        range: '武器',
        cost: '0',
        reqd: 'シーン1回',
        source: 'ウォーリア',
        raceName: 'ヒューリン',
        category: '不正分類',
        effect: '効果'
      }
    ]
  });
  assert.strictEqual(normalizedSkills.document.skills[0].slMax, 1);
  assert.strictEqual(normalizedSkills.document.schemaVersion, 2);
  assert.strictEqual(normalizedSkills.document.skills[0].cost, 0);
  assert.strictEqual(normalizedSkills.document.skills[0].raceName, 'ヒューリン');
  assert.strictEqual(normalizedSkills.document.skills[0].category, '不正分類');
  assert.ok(!normalizedSkills.warnings.some(line => line.includes('未対応の分類')));
  assert.strictEqual(api.__test.createBlankSkill().slMax, 1);
  assert.strictEqual(api.__test.createBlankSkill().roll, '');
  assert.strictEqual(api.__test.createBlankSkill().target, '');
  assert.strictEqual(api.__test.createBlankSkill().range, '');
  assert.strictEqual(api.__test.createBlankSkill().reqd, '');
  assert.strictEqual(api.__test.createBlankSkill().raceName, '');
  assert.ok(api.constants.SKILL_RACES.includes('ヒューリン'));
  assert.ok(api.constants.SKILL_RACES.includes('フェイ'));
  assert.ok(api.constants.SKILL_RACES.includes('ベスティア'));
  assert.ok(api.constants.SKILL_CLASS_SOURCES.includes('ウォーロード'));
  assert.ok(api.constants.SKILL_CLASS_SOURCES.includes('デッドアイ'));
  assert.ok(!api.constants.SKILL_RACES.includes('フェイ(ピクシー)'));
  assert.ok(!api.constants.SKILL_RACES.includes('ベスティア(クリプテッド)'));
  assert.ok(api.constants.SKILL_RACES.includes('ドラゴネット'));
  assert.strictEqual(api.normalizeSkillDocument({ schemaVersion: 2, skills: [{ name: '一般スキル', source: '一般' }] }).skills[0].source, 'general');
  assert.strictEqual(api.normalizeSkillDocument({ schemaVersion: 2, skills: [{ name: '上級スキル', source: 'ウォーロード' }] }).skills[0].source, 'ウォーロード');

  api.__test.setSkillsForTest([
    { id: 'export-skill-general', name: '一般出力テスト', source: 'general' },
    { id: 'export-skill-warlord', name: '上級出力テスト', source: 'ウォーロード' },
    { id: 'export-skill-custom', name: '自由入力出力テスト', source: '独自称号クラス' }
  ]);
  const allSkillExport = api.__test.exportDocumentForKind('skill', 'all');
  const parsedSkillExport = JSON.parse(JSON.stringify(allSkillExport));
  assert.deepStrictEqual(parsedSkillExport.skills.map(skill => skill.source), ['general', 'ウォーロード', '独自称号クラス']);
  assert.strictEqual(parsedSkillExport.skills[1].source, 'ウォーロード');
  assert.strictEqual(parsedSkillExport.skills[2].source, '独自称号クラス');
  api.__test.state.skillSearchQuery = '上級出力テスト';
  const filteredSkillExport = api.__test.exportDocumentForKind('skill', 'filtered');
  assert.strictEqual(filteredSkillExport.skills.length, 1);
  assert.strictEqual(filteredSkillExport.skills[0].source, 'ウォーロード');
  api.__test.state.skillSearchQuery = '';

  const sourceOptions = api.__test.getSkillSourceOptions({ querySelectorAll: () => [] });
  const customSourceIndex = sourceOptions.findIndex(option => option.value === '独自称号クラス');
  const warlordSourceIndex = sourceOptions.findIndex(option => option.value === 'ウォーロード');
  assert.ok(customSourceIndex >= 0);
  assert.ok(warlordSourceIndex > customSourceIndex, '上級以上のクラス候補はDB由来候補より後ろに並ぶこと');

  const oldStyleSkills = api.normalizeSkillDocumentWithWarnings(JSON.stringify([
    { name: '旧形式スキル', lv: '3', cost: '4', category: '魔術', race: 'エルダナーン' }
  ]));
  assert.strictEqual(oldStyleSkills.document.skills[0].slMax, 3);
  assert.strictEqual(oldStyleSkills.document.skills[0].cost, 4);
  assert.strictEqual(oldStyleSkills.document.skills[0].raceName, 'エルダナーン');
  assert.ok(oldStyleSkills.warnings.some(line => line.includes('旧形式')));
  const v1Skills = api.normalizeSkillDocumentWithWarnings({
    schemaVersion: 1,
    skills: [{ name: 'v1スキル', slMax: 2, source: 'general' }]
  });
  assert.strictEqual(v1Skills.document.schemaVersion, 2);
  const v2Skills = api.normalizeSkillDocumentWithWarnings({
    schemaVersion: 2,
    skills: [{ name: 'v2スキル', slMax: 3, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z' }]
  });
  assert.strictEqual(v2Skills.document.skills[0].updatedAt, '2026-01-03T00:00:00.000Z');
  assert.throws(() => api.normalizeSkillDocumentWithWarnings({ nope: [] }), /skills/);
  const skillList = api.normalizeSkillDocument({
    schemaVersion: 1,
    skills: [
      { name: 'サンプル攻撃スキル', source: 'ウォーリア', timing: 'メジャー', effect: 'ダメージ' },
      { name: 'サンプル防御スキル', source: 'アコライト', timing: 'DRの直後', category: '魔術' },
      { name: 'オールラウンド', source: 'race', raceName: 'ヒューリン', timing: 'パッシブ' }
    ]
  }).skills;
  assert.strictEqual(api.filterSkills(skillList, 'ウォーリア ダメージ').length, 1);
  assert.strictEqual(api.filterSkills(skillList, '魔術')[0].name, 'サンプル防御スキル');
  assert.strictEqual(api.filterSkills(skillList, 'ヒューリン')[0].name, 'オールラウンド');
  assert.strictEqual(api.filterSkills(skillList, 'おーるらうんど')[0].name, 'オールラウンド');

  const normalizedItems = api.normalizeItemDocumentWithWarnings({
    schemaVersion: 1,
    items: [
      {
        id: 'item-1',
        kind: '乗物',
        name: 'テスト乗物',
        type: '',
        level: '-',
        weight: '-',
        price: '購入不可',
        mountType: '個人',
        effect: '乗物',
        storage: {
          mode: 'capacity',
          capacityBonus: '10',
          targetType: '道具',
          maxItemWeight: '2',
          maxCount: '3',
          note: '収納'
        }
      }
    ]
  });
  assert.strictEqual(normalizedItems.document.items[0].kind, 'mount');
  assert.strictEqual(normalizedItems.document.schemaVersion, 2);
  assert.strictEqual(normalizedItems.document.items[0].type, '乗物');
  assert.strictEqual(normalizedItems.document.items[0].level, '―');
  assert.strictEqual(normalizedItems.document.items[0].weight, '―');
  assert.strictEqual(normalizedItems.document.items[0].price, '購入不可');
  assert.strictEqual(normalizedItems.document.items[0].storage.capacityBonus, 10);
  assert.strictEqual(normalizedItems.document.items[0].storage.maxCount, 3);
  assert.strictEqual(api.__test.createBlankInventoryItem().kind, 'item');
  const normalizedLinkDocument = api.normalizeDocumentWithWarnings({
    equipment: [
      { id: 'link-eq-a', name: '妖精の剣', slots: ['HandR'], type: '長剣', link: { tag: '妖精郷', threshold: '2', effect: '命中判定に+1。' } },
      { id: 'link-eq-b', name: '妖精の盾', slots: ['HandL'], type: '盾', linkTag: '妖精郷', linkThreshold: 2, linkEffect: '命中判定に+1。' }
    ]
  });
  assert.strictEqual(normalizedLinkDocument.document.equipment[0].link.tag, '妖精郷');
  assert.strictEqual(normalizedLinkDocument.document.equipment[0].link.threshold, 2);
  const oldStyleItems = api.normalizeItemDocumentWithWarnings(JSON.stringify([
    { name: '旧形式ポーション', type: 'ポーション', weight: '1', price: '30' }
  ]));
  assert.strictEqual(oldStyleItems.document.items[0].weight, 1);
  assert.ok(oldStyleItems.warnings.some(line => line.includes('旧形式')));
  const v1Items = api.normalizeItemDocumentWithWarnings({
    schemaVersion: 1,
    items: [{ name: 'v1ポーション', type: 'ポーション', weight: 1, price: 30 }]
  });
  assert.strictEqual(v1Items.document.schemaVersion, 2);
  const v2Items = api.normalizeItemDocumentWithWarnings({
    schemaVersion: 2,
    items: [{ name: 'v2ポーション', type: 'ポーション', weight: 1, price: 30, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z' }]
  });
  assert.strictEqual(v2Items.document.items[0].createdAt, '2026-01-01T00:00:00.000Z');
  assert.throws(() => api.normalizeItemDocumentWithWarnings({ nope: [] }), /items/);
  const inventoryList = api.normalizeItemDocument({
    schemaVersion: 1,
    items: [
      { name: 'サンプル道具セット', type: '道具', weight: 5, price: 10 },
      { name: 'サンプル回復アイテム', type: 'ポーション', weight: 1, price: 30 },
      { name: 'サンプル乗物A', kind: 'mount', type: '乗物', level: '-', weight: '-', mountType: '個人', price: '購入不可' }
    ]
  }).items;
  const normalizedPresetDocument = api.normalizeItemDocumentWithWarnings({
    schemaVersion: 1,
    items: [
      { id: 'preset-item-a', name: 'サンプル道具セット', type: '道具', weight: 5, price: 10 },
      { id: 'preset-item-b', name: 'サンプル回復アイテム', type: 'ポーション', weight: 1, price: 30 }
    ],
    presets: [
      { id: 'preset-items', name: '所持品セット', itemIds: ['preset-item-a'], itemNames: ['サンプル回復アイテム'], note: 'プリセット確認用' }
    ]
  });
  assert.deepStrictEqual(Array.from(normalizedPresetDocument.document.presets[0].itemIds), ['preset-item-a', 'preset-item-b']);
  assert.deepStrictEqual(Array.from(normalizedPresetDocument.document.presets[0].itemNames), []);
  assert.strictEqual(api.filterInventoryItems(inventoryList, 'ポーション')[0].name, 'サンプル回復アイテム');
  assert.strictEqual(api.filterInventoryItems(inventoryList, 'ﾎﾟｰｼｮﾝ')[0].name, 'サンプル回復アイテム');
  assert.strictEqual(api.filterInventoryItems(inventoryList, '個人')[0].name, 'サンプル乗物A');
  assert.strictEqual(api.__test.composeInventoryItemLine(inventoryList[2]), 'サンプル乗物A');
  api.__test.setInventoryItemsForTest(normalizedPresetDocument.document.items);
  api.__test.setItemPresetsForTest(normalizedPresetDocument.document.presets);
  api.__test.state.itemSearchQuery = '回復';
  const filteredItemExport = api.__test.exportDocumentForKind('item', 'filtered');
  assert.strictEqual(filteredItemExport.items.length, 1);
  assert.strictEqual(filteredItemExport.items[0].id, 'preset-item-b');
  assert.strictEqual(filteredItemExport.presets.length, 1, 'F6: keep preset with filtered references');
  assert.deepStrictEqual(Array.from(filteredItemExport.presets[0].itemIds), ['preset-item-b']);
  const parsedOwned = api.parseYutorizeInventoryLine('サンプル道具セット: メモ @[5]');
  assert.strictEqual(parsedOwned.name, 'サンプル道具セット');
  assert.strictEqual(parsedOwned.weight, '5');
  assert.strictEqual(parsedOwned.memo, 'メモ');
  assert.strictEqual(api.serializeYutorizeInventoryRows([parsedOwned]), 'サンプル道具セット: メモ @[5]');

  const fields = {};
  const names = [
    'armamentHandRName',
    'armamentHandRWeight',
    'armamentHandRAcc',
    'armamentHandRAtk',
    'armamentHandREva',
    'armamentHandRDef',
    'armamentHandRMDef',
    'armamentHandRIni',
    'armamentHandRMove',
    'armamentHandRRange',
    'armamentHandRType',
    'armamentHandRUsage',
    'armamentHandRNote',
    'armamentHandLName',
    'battleOtherNote',
    'cashbook',
    'items'
  ];
  for (const name of names) fields[name] = makeFakeField();

  const fakeDocument = {
    querySelector(selector) {
      const match = selector.match(/^\[name="(.+)"\]$/);
      return match ? fields[match[1]] || null : null;
    }
  };
  let calcBattleCalls = 0;
  let calcCashCalls = 0;
  let calcWeightCalls = 0;
  const fakeWindow = {
    calcBattle() {
      calcBattleCalls += 1;
    },
    calcCash() {
      calcCashCalls += 1;
    },
    calcWeight() {
      calcWeightCalls += 1;
    }
  };
  assert.strictEqual(api.appendInventoryItemPurchaseToCashbook(inventoryList[2], fakeDocument, fakeWindow), false);

  const item = api.normalizeDocument({
    schemaVersion: 1,
    equipment: [
      {
        name: 'サンプル片手武器A',
        slots: ['HandR'],
        weight: 6,
        acc: -1,
        atk: 7,
        price: 150,
        range: '至近',
        type: '長剣',
        usage: '片',
        magicItem: true,
        classRestriction: 'ウォーリア',
        note: '動作確認用の片手武器サンプル。実データではありません。',
        effectMemo: '命中判定に+1'
      }
    ]
  }).equipment[0];

  assert.strictEqual(api.applyEquipmentToSlot(item, 'HandR', fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.armamentHandRName.value, 'サンプル片手武器A');
  assert.strictEqual(fields.armamentHandRWeight.value, '6');
  assert.strictEqual(fields.armamentHandRAcc.value, '-1');
  assert.strictEqual(fields.armamentHandRAtk.value, '7');
  assert.strictEqual(fields.armamentHandRRange.value, '至近');
  assert.strictEqual(fields.armamentHandRType.value, '長剣');
  assert.strictEqual(fields.armamentHandRUsage.value, '片');
  assert.strictEqual(fields.armamentHandRNote.value, '動作確認用の片手武器サンプル。実データではありません。\n命中判定に+1\nマジックアイテム\n価格: 150G');
  assert.deepStrictEqual(Array.from(fields.armamentHandRName.events), ['input', 'change']);
  assert.strictEqual(calcBattleCalls, 1);

  assert.strictEqual(api.appendEquipmentPurchaseToCashbook(item, fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.cashbook.value, 'サンプル片手武器A::-150');
  assert.deepStrictEqual(Array.from(fields.cashbook.events), ['input', 'change']);
  assert.strictEqual(calcCashCalls, 1);

  const currentEquipmentFields = {
    armamentHandRName: makeFakeField(),
    cashbook: makeFakeField()
  };
  currentEquipmentFields.armamentHandRName.value = 'サンプル片手武器A';
  const currentEquipmentDocument = {
    querySelector(selector) {
      const match = selector.match(/^\[name="(.+)"\]$/);
      return match ? currentEquipmentFields[match[1]] || null : null;
    }
  };
  let currentEquipmentCashCalls = 0;
  const currentEquipmentWindow = {
    calcCash() {
      currentEquipmentCashCalls += 1;
    }
  };
  const currentEquipmentPurchase = api.appendEquippedEquipmentPurchasesToCashbook(currentEquipmentDocument, currentEquipmentWindow, [item]);
  assert.strictEqual(currentEquipmentPurchase.count, 1);
  assert.strictEqual(currentEquipmentPurchase.total, 150);
  assert.strictEqual(currentEquipmentFields.cashbook.value, 'サンプル片手武器A::-150');
  assert.strictEqual(currentEquipmentCashCalls, 1);
  const duplicateCurrentEquipmentPurchase = api.appendEquippedEquipmentPurchasesToCashbookWithUndo(currentEquipmentDocument, currentEquipmentWindow, [item]);
  assert.strictEqual(duplicateCurrentEquipmentPurchase.alreadyRecorded, true);
  assert.strictEqual(currentEquipmentFields.cashbook.value, 'サンプル片手武器A::-150');

  assert.strictEqual(api.clearSlot('HandR', fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.armamentHandRName.value, '');
  assert.strictEqual(fields.armamentHandRAtk.value, '');
  assert.strictEqual(calcBattleCalls, 2);

  const inventoryItem = api.normalizeItemDocument({
    schemaVersion: 1,
    items: [
      {
        name: 'サンプル道具セット',
        type: '道具',
        weight: 5,
        price: 10,
        effect: '動作確認用の道具セット風ダミー。実データではありません。'
      }
    ]
  }).items[0];
  assert.strictEqual(api.applyInventoryItemToSheet(inventoryItem, fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.items.value, 'サンプル道具セット: 動作確認用の道具セット風ダミー。実データではありません。 @[5]');
  assert.strictEqual(calcWeightCalls, 1);
  assert.strictEqual(api.appendInventoryItemPurchaseToCashbook(inventoryItem, fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.cashbook.value, 'サンプル片手武器A::-150\nサンプル道具セット::-10');
  assert.strictEqual(calcCashCalls, 2);
  const ownedRows = api.readOwnedItemsFromSheet(fakeDocument);
  assert.strictEqual(ownedRows[0].name, 'サンプル道具セット');
  assert.strictEqual(ownedRows[0].weight, '5');
  ownedRows[0].memo = '編集済み';
  assert.strictEqual(api.writeOwnedItemsToSheet(ownedRows, fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.items.value, 'サンプル道具セット: 編集済み @[5]');

  const linkedEquipment = normalizedLinkDocument.document.equipment;
  assert.strictEqual(api.__test.activeLinkEffectsForItems(linkedEquipment).length, 1);
  assert.deepStrictEqual(Array.from(api.__test.composeLinkSummaryLines(linkedEquipment)), [
    'リンクアイテム: 妖精郷（2/2）',
    '効果: 命中判定に+1。',
    '構成: 妖精の剣、妖精の盾'
  ]);
  fields.armamentHandRName.value = '妖精の剣';
  fields.armamentHandLName.value = '妖精の盾';
  const equippedLinks = api.readEquippedEquipmentFromSheet(fakeDocument, linkedEquipment);
  assert.strictEqual(equippedLinks.length, 2);
  assert.strictEqual(api.appendLinkSummaryToSheet(equippedLinks, fakeDocument, fakeWindow), true);
  assert.ok(fields.battleOtherNote.value.includes('リンクアイテム: 妖精郷（2/2）'));
  const linkSummaryFirst = fields.battleOtherNote.value;
  assert.strictEqual(api.appendLinkSummaryToSheet(equippedLinks, fakeDocument, fakeWindow), true);
  assert.strictEqual(fields.battleOtherNote.value, linkSummaryFirst);
  const linkFallbackFields = { items: makeFakeField() };
  const linkFallbackDocument = {
    querySelector(selector) {
      const match = selector.match(/^\[name="(.+)"\]$/);
      return match ? linkFallbackFields[match[1]] || null : null;
    }
  };
  assert.strictEqual(api.appendLinkSummaryToSheet(equippedLinks, linkFallbackDocument, fakeWindow), true);
  assert.strictEqual(api.appendLinkSummaryToSheet(equippedLinks, linkFallbackDocument, fakeWindow), true);
  assert.strictEqual((linkFallbackFields.items.value.match(/【データパレット:リンク効果】/g) || []).length, 1);
  const ambiguousEquipment = api.normalizeDocument({
    schemaVersion: 2,
    equipment: [
      { id: 'same-name-a', name: '同名の剣', slots: ['HandR'], type: '長剣' },
      { id: 'same-name-b', name: '同名の剣', slots: ['HandR'], type: '長剣' }
    ]
  }).equipment;
  fields.armamentHandRName.value = '同名の剣';
  const ambiguousMatches = api.matchEquippedEquipmentFromSheet(fakeDocument, ambiguousEquipment);
  assert.strictEqual(ambiguousMatches.equipment.length, 0);
  assert.strictEqual(ambiguousMatches.ambiguous.length, 1);
  fields.armamentHandRName.value = '妖精の剣';
  const presetItems = api.__test.resolvePresetItems(normalizedPresetDocument.document.presets[0], normalizedPresetDocument.document.items);
  assert.strictEqual(presetItems.length, 2);
  fields.items.value = '';
  assert.strictEqual(api.applyInventoryItemsToSheet(presetItems, fakeDocument, fakeWindow), 2);
  assert.ok(fields.items.value.includes('サンプル道具セット'));
  assert.ok(fields.items.value.includes('サンプル回復アイテム'));

  const hokanjoFields = {
    __forms: { MAKING: {} },
    game: makeFakeField(),
    IR_Auto_Select: { checked: false, events: [], dispatchEvent(event) { this.events.push(event.type); } },
    IR_id: makeFakeSelect(['0']),
    V_IR_id: makeFakeField(),
    IR_name: makeFakeField(),
    IR_weight: makeFakeField(),
    IR_price: makeFakeField(),
    IR_only_cls: makeFakeField(),
    IR_memo: makeFakeField(),
    IR_type: makeFakeField(),
    IR_lv: makeFakeField(),
    IR_shatei: makeFakeField(),
    BIR1: makeFakeField(),
    BIR2: makeFakeField(),
    BIR3: makeFakeField(),
    BIR4: makeFakeField(),
    BIR5: makeFakeField(),
    BIR6: makeFakeField(),
    BIR7: makeFakeField(),
    money: makeFakeField(),
    'item_name[]': [makeFakeField()],
    'item_weight[]': [makeFakeField()],
    'item_price[]': [makeFakeField()],
    'item_memo[]': [makeFakeField()]
  };
  hokanjoFields.game.value = 'ara2';
  hokanjoFields.money.value = '500';
  const hokanjoDocument = makeFakeDocument(hokanjoFields);
  let hokanjoBattleCalls = 0;
  let hokanjoPriceCalls = 0;
  let hokanjoItemWeightCalls = 0;
  let hokanjoItemPriceCalls = 0;
  const hokanjoWindow = {
    chgItemInput() {},
    chgItemName() {},
    chgBattle() {
      hokanjoBattleCalls += 1;
    },
    chgPrice() {
      hokanjoPriceCalls += 1;
    },
    chgItemWeight() {
      hokanjoItemWeightCalls += 1;
    },
    chgItemPrice() {
      hokanjoItemPriceCalls += 1;
    },
    chgWeight() {},
    cE() {}
  };

  assert.strictEqual(api.applyEquipmentToSlot(item, 'HandR', hokanjoDocument, hokanjoWindow), true);
  assert.strictEqual(hokanjoFields.IR_Auto_Select.checked, true);
  assert.strictEqual(hokanjoFields.IR_name.value, 'サンプル片手武器A');
  assert.strictEqual(hokanjoFields.IR_weight.value, '6');
  assert.strictEqual(hokanjoFields.IR_price.value, '150');
  assert.strictEqual(hokanjoFields.BIR1.value, '-1');
  assert.strictEqual(hokanjoFields.BIR2.value, '7');
  assert.strictEqual(hokanjoFields.IR_type.value, '長剣');
  assert.strictEqual(hokanjoFields.IR_only_cls.value, 'ウォーリア');
  assert.strictEqual(hokanjoFields.IR_shatei.value, '至近');
  assert.strictEqual(hokanjoBattleCalls, 1);
  assert.strictEqual(api.appendEquipmentPurchaseToCashbook(item, hokanjoDocument, hokanjoWindow), true);
  assert.strictEqual(hokanjoFields.money.value, '350');
  assert.strictEqual(hokanjoPriceCalls, 2);
  assert.strictEqual(api.clearSlot('HandR', hokanjoDocument, hokanjoWindow), true);
  assert.strictEqual(hokanjoFields.IR_name.value, '');
  assert.strictEqual(hokanjoFields.BIR2.value, '');

  assert.strictEqual(api.applyInventoryItemToSheet(inventoryItem, hokanjoDocument, hokanjoWindow), true);
  assert.strictEqual(hokanjoFields['item_name[]'][0].value, 'サンプル道具セット');
  assert.strictEqual(hokanjoFields['item_weight[]'][0].value, '5');
  assert.strictEqual(hokanjoFields['item_price[]'][0].value, '10');
  assert.strictEqual(hokanjoFields['item_memo[]'][0].value, '動作確認用の道具セット風ダミー。実データではありません。');
  assert.strictEqual(hokanjoItemWeightCalls, 1);
  assert.strictEqual(hokanjoItemPriceCalls, 1);
  const hokanjoOwnedRows = api.readOwnedItemsFromSheet(hokanjoDocument);
  assert.strictEqual(hokanjoOwnedRows[0].name, 'サンプル道具セット');
  hokanjoOwnedRows[0].memo = '保管庫編集済み';
  assert.strictEqual(api.writeOwnedItemsToSheet(hokanjoOwnedRows, hokanjoDocument, hokanjoWindow), true);
  assert.strictEqual(hokanjoFields['item_memo[]'][0].value, '保管庫編集済み');

  const skillFields = {};
  for (const name of [
    'skill1Name',
    'skill1Lv',
    'skill1Timing',
    'skill1Roll',
    'skill1Target',
    'skill1Range',
    'skill1Cost',
    'skill1Reqd',
    'skill1Category',
    'skill1Note'
  ]) {
    skillFields[name] = makeFakeField();
  }
  skillFields.skill1Lv.value = '5';
  skillFields.skill1Type = makeFakeSelect(['', 'general']);
  const fakeSkillDocument = makeFakeDocument(skillFields);
  let calcSkillsCalls = 0;
  let calcLvUpSkillsCalls = 0;
  const fakeSkillWindow = {
    calcSkills() {
      calcSkillsCalls += 1;
    },
    calcLvUpSkills() {
      calcLvUpSkillsCalls += 1;
    }
  };
  const skill = api.normalizeSkillDocument({
    schemaVersion: 1,
    skills: [
      {
        name: 'サンプル攻撃スキル',
        slMax: 5,
        timing: 'メジャー',
        roll: '命中判定',
        target: '単体',
        range: '武器',
        cost: 4,
        reqd: '―',
        source: 'ウォーリア',
        category: '',
        effect: '武器攻撃。'
      }
    ]
  }).skills[0];
  assert.strictEqual(api.applySkillToRow(skill, 1, fakeSkillDocument, fakeSkillWindow), true);
  assert.strictEqual(skillFields.skill1Name.value, 'サンプル攻撃スキル');
  assert.strictEqual(skillFields.skill1Lv.value, '5');
  assert.strictEqual(skillFields.skill1Timing.value, 'メジャー');
  assert.strictEqual(skillFields.skill1Roll.value, '命中判定');
  assert.strictEqual(skillFields.skill1Target.value, '単体');
  assert.strictEqual(skillFields.skill1Range.value, '武器');
  assert.strictEqual(skillFields.skill1Cost.value, '4');
  assert.strictEqual(skillFields.skill1Reqd.value, '―');
  assert.strictEqual(skillFields.skill1Type.value, 'ウォーリア');
  assert.ok(skillFields.skill1Type.options.some(option => option.value === 'ウォーリア'));
  assert.strictEqual(skillFields.skill1Note.value, '武器攻撃。');
  assert.strictEqual(calcSkillsCalls, 1);
  assert.strictEqual(calcLvUpSkillsCalls, 1);

  const hokanjoSkillFields = {
    __forms: { MAKING: {} },
    game: makeFakeField(),
    IR_name: makeFakeField(),
    'skill_name[]': [makeFakeField()],
    'S_skill_lv[]': [makeFakeSelect(['0', '1', '2', '3', '4', '5'])],
    'skill_lv[]': [makeFakeField()],
    'skill_timing[]': [makeFakeField()],
    'skill_hantei[]': [makeFakeField()],
    'skill_taisho[]': [makeFakeField()],
    'skill_range[]': [makeFakeField()],
    'skill_cost[]': [makeFakeField()],
    'skill_page[]': [makeFakeField()],
    'skill_memo[]': [makeFakeField()],
    'skill_shozoku[]': [makeFakeField()]
  };
  hokanjoSkillFields.game.value = 'ara2';
  const hokanjoSkillDocument = makeFakeDocument(hokanjoSkillFields);
  let hokanjoSkillLevelCalls = 0;
  const hokanjoSkillWindow = {
    changeSkillLevel() {
      hokanjoSkillLevelCalls += 1;
    },
    cE() {}
  };
  assert.strictEqual(api.applySkillToEmptyRow(skill, hokanjoSkillDocument, hokanjoSkillWindow), true);
  assert.strictEqual(hokanjoSkillFields['skill_name[]'][0].value, 'サンプル攻撃スキル');
  assert.strictEqual(hokanjoSkillFields['S_skill_lv[]'][0].value, '1');
  assert.strictEqual(hokanjoSkillFields['skill_lv[]'][0].value, '1');
  assert.strictEqual(hokanjoSkillFields['skill_timing[]'][0].value, 'メジャー');
  assert.strictEqual(hokanjoSkillFields['skill_hantei[]'][0].value, '命中判定');
  assert.strictEqual(hokanjoSkillFields['skill_taisho[]'][0].value, '単体');
  assert.strictEqual(hokanjoSkillFields['skill_range[]'][0].value, '武器');
  assert.strictEqual(hokanjoSkillFields['skill_cost[]'][0].value, '4');
  assert.strictEqual(hokanjoSkillFields['skill_page[]'][0].value, '-');
  assert.strictEqual(hokanjoSkillFields['skill_memo[]'][0].value, '武器攻撃。');
  assert.strictEqual(hokanjoSkillFields['skill_shozoku[]'][0].value, 'ウォーリア');
  assert.strictEqual(hokanjoSkillLevelCalls, 1);
}

function resolvePlaywright() {
  return require.resolve('playwright');
}

function fileUrl(filePath) {
  return 'file:///' + path.resolve(filePath).replace(/\\/g, '/');
}

async function checkSkillRowReordering(browser) {
  const page = await browser.newPage();
  page.on('dialog', dialog => dialog.message().includes('選択肢を追加') ? dialog.accept() : dialog.dismiss());
  const skill = {
    name: '行ずれテストスキル',
    timing: 'マイナー',
    roll: '自動成功',
    target: '自身',
    range: '至近',
    cost: 7,
    reqd: 'シーン1回',
    source: 'ウォーロード',
    category: '魔術',
    effect: '同じ行へ入る効果。\n2行目。'
  };
  const expected = {
    Name: skill.name,
    Lv: '1',
    Timing: skill.timing,
    Roll: skill.roll,
    Target: skill.target,
    Range: skill.range,
    Cost: String(skill.cost),
    Reqd: skill.reqd,
    Type: skill.source,
    Category: skill.category,
    Note: skill.effect.replace(/\r?\n/g, ' / ')
  };
  const row = id => page.locator(`[data-skill-row="${id}"]`);
  const readRow = id => row(id).evaluate(element => Object.fromEntries(
    Array.from(element.querySelectorAll('[name]'), field => [field.name.replace(/^skill[0-9]+/, ''), field.value])
  ));
  try {
    await page.goto(fileUrl(path.join(root, 'test', 'fixture.html')) + '?mode=blanksheet', { waitUntil: 'load' });
    await page.addStyleTag({ path: path.join(root, 'src', 'content.css') });
    await require('./content-loader').inject(page, root);
    await page.waitForSelector('#ytar2e-toggle');
    await page.evaluate(item => {
      window.YTAR2EEquipmentHelper.__test.setSkillsForTest([item]);
      window.addSkill();
    }, skill);
    await page.waitForFunction(() => document.querySelector('[data-skill-row="3"] [name$="Name"]').dataset.ytar2eSkillSuggestAttached === '1');

    const firstRowBefore = await readRow('1');
    const addedRowBefore = await readRow('3');
    await page.evaluate(() => {
      const table = document.getElementById('skills-table');
      table.insertBefore(table.querySelector('[data-skill-row="2"]'), table.querySelector('[data-skill-row="1"]'));
      window.renumberSkillRows();
    });
    await row('2').locator('[name$="Name"]').fill('行ずれ');
    await page.locator('#ytar2e-suggest .ytar2e-suggest-row').first().click();
    assert.deepStrictEqual(await readRow('2'), expected, '並べ替え後も名称・詳細は入力した行へ入ること');
    assert.deepStrictEqual(await readRow('1'), firstRowBefore, '並べ替え後の別行を変更しないこと');
    assert.deepStrictEqual(await readRow('3'), addedRowBefore, '追加済みの別行を変更しないこと');

    await row('3').locator('[name$="Name"]').fill('行ずれ');
    await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
    await page.evaluate(() => {
      const table = document.getElementById('skills-table');
      table.insertBefore(table.querySelector('[data-skill-row="3"]'), table.querySelector('[data-skill-row="2"]'));
      window.renumberSkillRows();
      document.querySelector('#ytar2e-suggest .ytar2e-suggest-row').click();
    });
    assert.deepStrictEqual(await readRow('3'), expected, '候補表示中に行番号が変わっても同じ行へ入ること');
    assert.deepStrictEqual(await readRow('2'), expected, '候補表示中の並べ替えで別行を変更しないこと');
    assert.deepStrictEqual(await readRow('1'), firstRowBefore);

    await page.evaluate(() => {
      document.querySelector('[data-skill-row="3"]').remove();
      window.renumberSkillRows();
    });
    await row('1').locator('[name$="Name"]').fill('行ずれ');
    await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
  await page.keyboard.press('Enter');
    assert.deepStrictEqual(await readRow('1'), { ...expected, Lv: '5' }, '行削除後も同じ行へ転記し、既存Lvを維持すること');
    assert.deepStrictEqual(await readRow('2'), expected, '行削除後に別行へ転記しないこと');
  } finally {
    await page.close();
  }
}

async function waitForPanelSearch(page) {
  await page.waitForFunction(() => {
    const state = window.YTAR2EEquipmentHelper.__test.state;
    const query = state.activeKind === 'skill' ? state.skillSearchQuery : state.activeKind === 'item' ? state.itemSearchQuery : state.searchQuery;
    return document.querySelector('#ytar2e-panel input[type="search"]')?.value === query && document.querySelector('#ytar2e-panel input[type="search"]')?.dataset.searchPending !== 'true';
  });
}

async function checkBrowserSmoke() {
  const playwrightPath = resolvePlaywright();

  const { chromium } = require(playwrightPath);
  await require('./extension-test')(chromium, root);
  const browser = await chromium.launch({ headless: true });
  try {
    await require('./ui-accessibility-test')(browser, root);
    await require('./backup-regression-test')(browser, root);
    await require('./mutation-actions-test')(browser, root);
    await require('./interaction-regression-test')(browser, root);
    await require('./data-safety-browser-test')(browser, root);
    await require('./audit-features-test')(browser, root);
    await require('./slots-test')(browser, root);
    await checkSkillRowReordering(browser);
    await require('./ui-refinement-test')(browser, root);
    await require('./data-management-test')(browser, root);
  } catch (error) {
    await browser.close();
    throw error;
  }
  try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];

  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto(fileUrl(path.join(root, 'test', 'fixture.html')) + '?mode=blanksheet', { waitUntil: 'load' });
  await page.addStyleTag({ path: path.join(root, 'src', 'content.css') });
  await require('./content-loader').inject(page, root);
  await page.waitForSelector('#ytar2e-toggle');
  const sheetDatalists = await page.evaluate(() => ({
    bodyType: document.querySelector('[name="armamentBodyType"]').getAttribute('list'),
    bodyUsage: document.querySelector('[name="armamentBodyUsage"]').getAttribute('list')
  }));

  await page.focus('[name="armamentHandRName"]');
  await page.fill('[name="armamentHandRName"]', '片手武器');
  await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
  const equipmentSuggestionText = await page.locator('#ytar2e-suggest .ytar2e-suggest-row').first().textContent();
  assert.ok(equipmentSuggestionText.includes('説明・効果: 動作確認用の片手武器サンプル。'));
  await page.keyboard.press('Enter');

  const applied = await page.evaluate(() => ({
    name: document.querySelector('[name="armamentHandRName"]').value,
    weight: document.querySelector('[name="armamentHandRWeight"]').value,
    acc: document.querySelector('[name="armamentHandRAcc"]').value,
    atk: document.querySelector('[name="armamentHandRAtk"]').value,
    type: document.querySelector('[name="armamentHandRType"]').value,
    usage: document.querySelector('[name="armamentHandRUsage"]').value,
    note: document.querySelector('[name="armamentHandRNote"]').value,
    calcBattleCalls: window.__calcBattleCalls
  }));

  await page.click('#ytar2e-toggle');
  await page.waitForSelector('#ytar2e-panel.ytar2e-open');
  await waitForPanelSearch(page);
  const tabLabels = await page.$$eval('.ytar2e-tab', tabs => tabs.map(tab => tab.textContent));
  assert.deepStrictEqual(tabLabels, ['検索・編集', 'データ管理']);
  const jsonTab = page.locator('.ytar2e-tab', { hasText: 'データ管理' });
  assert.strictEqual(await jsonTab.count(), 1);
  await jsonTab.click();
  const exportScopeSelect = page.locator('#ytar2e-panel select[aria-label="書き出す範囲"]');
  assert.strictEqual(await exportScopeSelect.count(), 1);
  const exportScopeLabels = await exportScopeSelect.locator('option').allTextContents();
  assert.strictEqual(exportScopeLabels.length, 2);
  assert.ok(exportScopeLabels[0].startsWith('DB全体（'));
  assert.ok(exportScopeLabels[1].startsWith('現在の検索・絞り込み結果（'));
  await exportScopeSelect.selectOption('filtered');
  const selectedExportScope = await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.exportScopes.equipment);
  assert.strictEqual(selectedExportScope, 'filtered');
  const editConditionsButton = page.locator('#ytar2e-panel .ytar2e-button', { hasText: '検索・条件を編集' });
  assert.strictEqual(await editConditionsButton.count(), 1);
  await editConditionsButton.click();
  await page.waitForSelector('.ytar2e-search-panel');
  const handleBox = await page.locator('.ytar2e-resize-handle').boundingBox();
  const panelWidthBefore = await page.locator('#ytar2e-panel').evaluate(el => Math.round(el.getBoundingClientRect().width));
  await page.mouse.move(handleBox.x + 4, handleBox.y + 40);
  await page.mouse.down();
  await page.mouse.move(handleBox.x - 80, handleBox.y + 40);
  await page.mouse.up();
  const panelWidthAfter = await page.locator('#ytar2e-panel').evaluate(el => Math.round(el.getBoundingClientRect().width));
  assert.ok(panelWidthAfter > panelWidthBefore + 40, 'side panel should be resizable wider');
  await page.locator('.ytar2e-collapse-toggle').click();
  const collapsedPanel = await page.evaluate(() => ({
    open: document.querySelector('#ytar2e-panel').classList.contains('ytar2e-open'),
    toggleHidden: document.querySelector('#ytar2e-toggle').hidden
  }));
  assert.deepStrictEqual(collapsedPanel, { open: false, toggleHidden: false });
  await page.click('#ytar2e-toggle');
  await page.waitForSelector('#ytar2e-panel.ytar2e-open');
  assert.strictEqual(await page.locator('.ytar2e-search-panel').count(), 1);
  assert.strictEqual(await page.locator('.ytar2e-toolbar-secondary').count(), 1);
  assert.strictEqual(await page.locator('.ytar2e-result-summary').count(), 1);
  const targetOptions = await page.$$eval('#ytar2e-panel .ytar2e-quick-chips[aria-label="転記先で絞り込み"] .ytar2e-quick-chip-label', options => options.map(option => option.textContent));
  await page.fill('#ytar2e-panel input[type="search"]', '片手武器');
  await waitForPanelSearch(page);
  const panelResultCount = await page.locator('.ytar2e-card-title', { hasText: 'サンプル片手武器A' }).count();
  await page.locator('.ytar2e-filter-panel').evaluate(element => { element.open = true; });
  await page.locator('.ytar2e-filter-group', { hasText: '種別' }).evaluate(element => { element.open = true; });
  await page.locator('[name="filter-type"][value="長剣"]').check();
  const equipmentTypeSummary = await page.locator('.ytar2e-filter-group', { hasText: '種別' }).first().locator('summary').textContent();
  assert.ok(equipmentTypeSummary.includes('長剣'), 'equipment filter summary should show selected values');
  const equipmentFilterChipCount = await page.locator('.ytar2e-chip', { hasText: '種別: 長剣' }).count();
  assert.strictEqual(equipmentFilterChipCount, 1);
  await page.locator('[name="filter-type"][value="長剣"]').uncheck();
  const equipmentRangeGroup = page.locator('.ytar2e-range-filter-group').first();
  await equipmentRangeGroup.evaluate(element => { element.open = true; });
  const priceMinInput = equipmentRangeGroup.locator('[name="filter-priceMin"]');
  assert.strictEqual(await priceMinInput.getAttribute('inputmode'), 'numeric');
  await priceMinInput.fill('100');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.ytar2e-range-filter-group > summary')).some(el => el.textContent.includes('価格: 100以上')));
  const equipmentRangeSummary = await equipmentRangeGroup.locator('summary').textContent();
  assert.ok(equipmentRangeSummary.includes('価格: 100以上'), 'equipment range summary should show active range');
  await page.locator('.ytar2e-filter-reset').click();
  await waitForPanelSearch(page);
  const filterResetState = await page.evaluate(() => ({
    search: document.querySelector('#ytar2e-panel input[type="search"]').value,
    priceMin: window.YTAR2EEquipmentHelper.__test.state.equipmentFilters.priceMin,
    typeCount: window.YTAR2EEquipmentHelper.__test.state.equipmentFilters.type.length
  }));
  assert.deepStrictEqual(filterResetState, { search: '', priceMin: '', typeCount: 0 });
  await page.fill('#ytar2e-panel input[type="search"]', '片手武器');
  await waitForPanelSearch(page);
  await page.locator('.ytar2e-card .ytar2e-button', { hasText: '収支へ購入反映' }).first().click();
  const cashbook = await page.evaluate(() => ({
    value: document.querySelector('[name="cashbook"]').value,
    calcCashCalls: window.__calcCashCalls
  }));
  await page.getByRole('button', { name: '右手の装備入力をリセット', exact: true }).click();
  const reset = await page.evaluate(() => ({
    name: document.querySelector('[name="armamentHandRName"]').value,
    atk: document.querySelector('[name="armamentHandRAtk"]').value,
    calcBattleCalls: window.__calcBattleCalls
  }));

  assert.deepStrictEqual(applied, {
    name: 'サンプル片手武器A',
    weight: '6',
    acc: '-1',
    atk: '7',
    type: '長剣',
    usage: '片',
    note: '動作確認用の片手武器サンプル。実データではありません。\n価格: 150G',
    calcBattleCalls: 1
  });
  assert.ok(targetOptions.includes('すべて'), 'transfer target chips should include all option');
  assert.ok(targetOptions.includes('右手/左手'), 'transfer target chips should include hand pair option');
  assert.deepStrictEqual(sheetDatalists, {
    bodyType: 'ytar2e-sheet-type-options',
    bodyUsage: 'ytar2e-sheet-usage-options'
  });
  assert.deepStrictEqual(cashbook, {
    value: 'サンプル片手武器A::-150',
    calcCashCalls: 1
  });
  assert.deepStrictEqual(reset, {
    name: '',
    atk: '',
    calcBattleCalls: 2
  });
  assert.ok(panelResultCount >= 1, 'side panel should render equipment results');
  const equipmentCardText = await page.locator('.ytar2e-card', { hasText: 'サンプル片手武器A' }).first().textContent();
  assert.ok(equipmentCardText.includes('重量:6'), 'equipment card should show non-zero weight');
  assert.ok(equipmentCardText.includes('命中:-1'), 'equipment card should show non-zero accuracy');
  assert.ok(!equipmentCardText.includes('回避 0') && !equipmentCardText.includes('回避:0'), 'equipment card should hide zero evasion');
  assert.ok(!equipmentCardText.includes('物防 0') && !equipmentCardText.includes('物防:0'), 'equipment card should hide zero physical defense');

  const editViewOptions = await page.$$eval('#ytar2e-panel select option', options => options.map(option => option.textContent));
  assert.ok(editViewOptions.includes('1行'), 'edit view should include one-line mode');
  assert.ok(editViewOptions.includes('コンパクト'), 'edit view should include compact mode');
  assert.ok(editViewOptions.includes('一覧'), 'edit view should include table mode');

  await page.selectOption('[name="equipment-add-preset"]', 'armor-body');
  await page.locator('#ytar2e-panel .ytar2e-button', { hasText: '追加' }).first().click();
  await page.waitForSelector('form.ytar2e-card [name="equipment-form-preset"]');
  const equipmentAddPresetState = await page.evaluate(() => ({
    bodyChecked: document.querySelector('form.ytar2e-card [name="slots"][value="Body"]').checked,
    type: document.querySelector('form.ytar2e-card [name="type"]').value,
    usage: document.querySelector('form.ytar2e-card [name="usage"]').value,
    range: document.querySelector('form.ytar2e-card [name="range"]').value
  }));
  assert.deepStrictEqual(equipmentAddPresetState, {
    bodyChecked: true,
    type: '防具',
    usage: '胴部',
    range: '―'
  });
  await page.selectOption('form.ytar2e-card [name="equipment-form-preset"]', 'shield');
  const equipmentFormPresetState = await page.evaluate(() => ({
    handRChecked: document.querySelector('form.ytar2e-card [name="slots"][value="HandR"]').checked,
    handLChecked: document.querySelector('form.ytar2e-card [name="slots"][value="HandL"]').checked,
    bodyChecked: document.querySelector('form.ytar2e-card [name="slots"][value="Body"]').checked,
    type: document.querySelector('form.ytar2e-card [name="type"]').value,
    usage: document.querySelector('form.ytar2e-card [name="usage"]').value
  }));
  assert.deepStrictEqual(equipmentFormPresetState, {
    handRChecked: true,
    handLChecked: true,
    bodyChecked: false,
    type: '盾',
    usage: '片'
  });
  await page.locator('form.ytar2e-card .ytar2e-button', { hasText: 'キャンセル' }).click();

  await page.locator('.ytar2e-button', { hasText: '編集' }).first().click();
  await page.waitForSelector('.ytar2e-inline-form');
  const inlineFormCount = await page.locator('.ytar2e-inline-form').count();
  assert.strictEqual(inlineFormCount, 1);
  const equipmentClassRestrictionFieldCount = await page.locator('.ytar2e-inline-form [name="classRestriction"]').count();
  assert.strictEqual(equipmentClassRestrictionFieldCount, 1);
  const equipmentDescriptionFieldCount = await page.locator('.ytar2e-inline-form [name="description"]').count();
  assert.strictEqual(equipmentDescriptionFieldCount, 1);
  const legacyEquipmentMemoFieldCount = await page.locator('.ytar2e-inline-form [name="note"], .ytar2e-inline-form [name="effectMemo"]').count();
  assert.strictEqual(legacyEquipmentMemoFieldCount, 0);
  const equipmentMagicFieldCount = await page.locator('.ytar2e-inline-form [name="magicItem"]').count();
  assert.strictEqual(equipmentMagicFieldCount, 1);
  const equipmentFormLinkDetailsOpen = await page.locator('.ytar2e-inline-form details', { hasText: 'リンク装備' }).first().evaluate(element => element.open);
  assert.strictEqual(equipmentFormLinkDetailsOpen, false);
  const equipmentRangeTag = await page.locator('.ytar2e-inline-form [name="range"]').evaluate(element => element.tagName);
  assert.strictEqual(equipmentRangeTag, 'INPUT');
  await page.locator('.ytar2e-inline-form [name="range"]').fill('視界');
  assert.strictEqual(await page.locator('.ytar2e-inline-form [name="range"]').inputValue(), '視界');
  await page.locator('.ytar2e-inline-form .ytar2e-button', { hasText: '保存' }).click();
  const closedEquipmentInlineFormCount = await page.locator('.ytar2e-inline-form').count();
  assert.strictEqual(closedEquipmentInlineFormCount, 0);

  await page.fill('#ytar2e-panel input[type="search"]', '');
  await waitForPanelSearch(page);
  const equipmentBulkAdd = page.locator('.ytar2e-bulk-add', { hasText: '表に入力した装備' });
  await equipmentBulkAdd.locator('summary').first().click();
  const equipmentBulkFirstRow = equipmentBulkAdd.locator('.ytar2e-sheet-body .ytar2e-sheet-row').first();
  await equipmentBulkFirstRow.locator('[name="name"]').evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, '表追加テスト装備\t胴部\t1\t0\t0\t0\t0\t4\t0\t0\t0\t80\t―\t防具\t\t胴部\tはい\t\t表から追加した防具');
  await equipmentBulkAdd.locator('.ytar2e-button', { hasText: '表から追加' }).click();
  const equipmentBulkState = await page.evaluate(() => {
    const item = window.YTAR2EEquipmentHelper.__test.state.equipment.find(entry => entry.name === '表追加テスト装備');
    return item && {
      slots: item.slots,
      type: item.type,
      usage: item.usage,
      magicItem: item.magicItem,
      def: item.def,
      price: item.price,
      description: item.note,
      effectMemo: item.effectMemo
    };
  });
  assert.deepStrictEqual(equipmentBulkState, {
    slots: ['Body'],
    type: '防具',
    usage: '胴部',
    magicItem: true,
    def: 4,
    price: 80,
    description: '表から追加した防具',
    effectMemo: ''
  });
  await page.locator('.ytar2e-filter-panel').evaluate(element => { element.open = true; });
  await page.locator('.ytar2e-filter-group', { hasText: 'マジックアイテム' }).evaluate(element => { element.open = true; });
  await page.locator('[name="filter-magicItem"][value="マジックアイテム"]').check();
  const magicFilterChipCount = await page.locator('.ytar2e-chip', { hasText: 'マジックアイテム: マジックアイテム' }).count();
  const magicFilteredState = await page.evaluate(() => ({
    filterCount: window.YTAR2EEquipmentHelper.__test.state.equipmentFilters.magicItem.length,
    tableItemVisible: Array.from(document.querySelectorAll('.ytar2e-card-title')).some(element => element.textContent.includes('表追加テスト装備')),
    normalItemVisible: Array.from(document.querySelectorAll('.ytar2e-card-title')).some(element => element.textContent.includes('サンプル片手武器A'))
  }));
  assert.strictEqual(magicFilterChipCount, 1);
  assert.deepStrictEqual(magicFilteredState, {
    filterCount: 1,
    tableItemVisible: true,
    normalItemVisible: false
  });
  await page.locator('.ytar2e-filter-reset').click();
  await waitForPanelSearch(page);
  await equipmentBulkAdd.locator('summary').first().click();
  await equipmentBulkAdd.locator('.ytar2e-json-paste summary').click();
  await equipmentBulkAdd.locator('.ytar2e-json-paste textarea').fill('[{"name":"JSON追加テスト装備","slots":["Body"],"price":10}]');
  await equipmentBulkAdd.locator('.ytar2e-json-paste .ytar2e-button', { hasText: '貼り付け内容を追加' }).click();
  const bulkAddedCount = await page.locator('.ytar2e-card-title', { hasText: 'JSON追加テスト装備' }).count();
  assert.strictEqual(bulkAddedCount, 1);

  await page.evaluate(() => {
    const original = document.querySelector('[data-skill-row="1"]');
    const duplicate = original.cloneNode(true);
    duplicate.dataset.skillRow = 'duplicate-1';
    duplicate.querySelectorAll('[data-ytar2e-skill-suggest-attached]').forEach(element => {
      element.removeAttribute('data-ytar2e-skill-suggest-attached');
    });
    duplicate.querySelectorAll('input, textarea').forEach(element => {
      element.value = '';
    });
    duplicate.querySelector('[name="skill1Lv"]').value = '2';
    original.parentElement.appendChild(duplicate);
  });
  await page.waitForFunction(() => {
    const fields = document.querySelectorAll('[name="skill1Name"]');
    return fields.length === 2 && fields[1].dataset.ytar2eSkillSuggestAttached === '1';
  });
  const duplicateSkillName = page.locator('[name="skill1Name"]').nth(1);
  await duplicateSkillName.fill('サンプル攻撃スキル');
  await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
  const skillSuggestionText = await page.locator('#ytar2e-suggest .ytar2e-suggest-row').first().textContent();
  assert.ok(skillSuggestionText.includes('効果: 動作確認用の攻撃スキル風ダミーテキスト。'));
  await page.keyboard.press('Enter');
  const duplicateSkillApplied = await page.evaluate(() => {
    const original = document.querySelector('[data-skill-row="1"]');
    const duplicate = document.querySelector('[data-skill-row="duplicate-1"]');
    return {
      originalName: original.querySelector('[name="skill1Name"]').value,
      originalTiming: original.querySelector('[name="skill1Timing"]').value,
      duplicateName: duplicate.querySelector('[name="skill1Name"]').value,
      duplicateLv: duplicate.querySelector('[name="skill1Lv"]').value,
      duplicateTiming: duplicate.querySelector('[name="skill1Timing"]').value
    };
  });
  assert.deepStrictEqual(duplicateSkillApplied, {
    originalName: '',
    originalTiming: '',
    duplicateName: 'サンプル攻撃スキル',
    duplicateLv: '2',
    duplicateTiming: 'メジャー'
  });
  await page.evaluate(() => {
    document.querySelector('[data-skill-row="duplicate-1"]').remove();
    window.__calcSkillsCalls = 0;
    window.__calcLvUpSkillsCalls = 0;
  });

  await page.focus('[name="skill1Name"]');
  await page.fill('[name="skill1Name"]', 'サンプル攻撃スキル');
  await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
  await page.keyboard.press('Enter');
  const appliedSkill = await page.evaluate(() => ({
    name: document.querySelector('[name="skill1Name"]').value,
    lv: document.querySelector('[name="skill1Lv"]').value,
    timing: document.querySelector('[name="skill1Timing"]').value,
    roll: document.querySelector('[name="skill1Roll"]').value,
    target: document.querySelector('[name="skill1Target"]').value,
    range: document.querySelector('[name="skill1Range"]').value,
    cost: document.querySelector('[name="skill1Cost"]').value,
    source: document.querySelector('[name="skill1Type"]').value,
    note: document.querySelector('[name="skill1Note"]').value,
    calcSkillsCalls: window.__calcSkillsCalls,
    calcLvUpSkillsCalls: window.__calcLvUpSkillsCalls
  }));

  await page.locator('.ytar2e-kind-button', { hasText: 'スキル' }).click();
  await page.fill('#ytar2e-panel input[type="search"]', 'サンプル防御スキル');
  await waitForPanelSearch(page);
  const skillPanelResultCount = await page.locator('.ytar2e-card-title', { hasText: 'サンプル防御スキル' }).count();
  await page.locator('.ytar2e-filter-panel').evaluate(element => { element.open = true; });
  await page.locator('.ytar2e-filter-group', { hasText: 'タイミング' }).evaluate(element => { element.open = true; });
  await page.locator('[name="filter-timing"][value="DRの直後"]').check();
  const skillFilterChipCount = await page.locator('.ytar2e-chip', { hasText: 'タイミング: DRの直後' }).count();
  assert.strictEqual(skillFilterChipCount, 1);
  const skillSourceFilterGroup = page.locator('.ytar2e-filter-group', { hasText: '取得元' });
  assert.strictEqual(await skillSourceFilterGroup.count(), 1);
  await skillSourceFilterGroup.evaluate(element => { element.open = true; });
  const generalSourceFilter = page.locator('[name="filter-source"][value="general"]');
  const advancedSourceFilter = page.locator('[name="filter-source"][value="ウォーロード"]');
  assert.strictEqual(await generalSourceFilter.count(), 1);
  assert.strictEqual(await advancedSourceFilter.count(), 1);
  await generalSourceFilter.check();
  await advancedSourceFilter.check();
  const skillSourceFilterState = await page.evaluate(() => ({
    values: window.YTAR2EEquipmentHelper.__test.state.skillFilters.source,
    chips: Array.from(document.querySelectorAll('.ytar2e-chip')).map(element => element.textContent)
  }));
  assert.deepStrictEqual(skillSourceFilterState.values, ['general', 'ウォーロード']);
  assert.ok(skillSourceFilterState.chips.some(text => text.includes('取得元: 一般')));
  assert.ok(skillSourceFilterState.chips.some(text => text.includes('取得元: ウォーロード')));
  await generalSourceFilter.uncheck();
  await advancedSourceFilter.uncheck();
  await page.locator('.ytar2e-button', { hasText: '空き欄へ追加' }).first().click();
  const panelSkillApplied = await page.evaluate(() => ({
    name: document.querySelector('[name="skill2Name"]').value,
    lv: document.querySelector('[name="skill2Lv"]').value,
    timing: document.querySelector('[name="skill2Timing"]').value,
    category: document.querySelector('[name="skill2Category"]').value,
    source: document.querySelector('[name="skill2Type"]').value,
    note: document.querySelector('[name="skill2Note"]').value,
    calcSkillsCalls: window.__calcSkillsCalls,
    calcLvUpSkillsCalls: window.__calcLvUpSkillsCalls
  }));

  assert.deepStrictEqual(appliedSkill, {
    name: 'サンプル攻撃スキル',
    lv: '5',
    timing: 'メジャー',
    roll: '命中判定',
    target: '単体',
    range: '武器',
    cost: '4',
    source: 'general',
    note: '動作確認用の攻撃スキル風ダミーテキスト。実データではありません。',
    calcSkillsCalls: 1,
    calcLvUpSkillsCalls: 1
  });
  assert.ok(skillPanelResultCount >= 1, 'side panel should render skill results');
  assert.deepStrictEqual(panelSkillApplied, {
    name: 'サンプル防御スキル',
    lv: '1',
    timing: 'DRの直後',
    category: '魔術',
    source: 'general',
    note: '動作確認用の防御スキル風ダミーテキスト。実データではありません。',
    calcSkillsCalls: 2,
    calcLvUpSkillsCalls: 2
  });

  await page.locator('.ytar2e-button', { hasText: '編集' }).first().click();
  await page.waitForSelector('.ytar2e-inline-form');
  const skillInlineFormCount = await page.locator('.ytar2e-inline-form').count();
  assert.strictEqual(skillInlineFormCount, 1);
  const skillRaceFieldCount = await page.locator('.ytar2e-inline-form [name="raceName"]').count();
  assert.strictEqual(skillRaceFieldCount, 1);
  const skillCategoryInputCount = await page.locator('.ytar2e-inline-form input[name="category"]').count();
  assert.strictEqual(skillCategoryInputCount, 1);
  const skillMaxFieldCount = await page.locator('.ytar2e-inline-form [name="slMax"]').count();
  assert.strictEqual(skillMaxFieldCount, 1);
  const skillSourceInputCount = await page.locator('.ytar2e-inline-form input[name="source"]').count();
  assert.strictEqual(skillSourceInputCount, 1);
  assert.strictEqual(await page.locator('.ytar2e-inline-form input[name="source"]').inputValue(), '一般');
  const advancedSkillSourceOptionCount = await page.locator('#ytar2e-skill-list-source option[value="ウォーロード"]').count();
  assert.strictEqual(advancedSkillSourceOptionCount, 1);
  const generalSkillSourceOptionCount = await page.locator('#ytar2e-skill-list-source option[value="一般"]').count();
  assert.strictEqual(generalSkillSourceOptionCount, 1);
  const internalGeneralSkillSourceOptionCount = await page.locator('#ytar2e-skill-list-source option[value="general"]').count();
  assert.strictEqual(internalGeneralSkillSourceOptionCount, 0);
  await page.locator('.ytar2e-inline-form [name="source"]').fill('独自称号クラス');
  const skillRaceValue = await page.locator('.ytar2e-inline-form [name="raceName"]').inputValue();
  assert.strictEqual(skillRaceValue, '');
  const skillRaceOptionCount = await page.locator('#ytar2e-skill-list-raceName option[value="フェイ"]').count();
  assert.strictEqual(skillRaceOptionCount, 1);
  const detailedSkillRaceOptionCount = await page.locator('#ytar2e-skill-list-raceName option[value="フェイ(ピクシー)"]').count();
  assert.strictEqual(detailedSkillRaceOptionCount, 0);
  const extraSkillRaceOptionCount = await page.locator('#ytar2e-skill-list-raceName option[value="ドラゴネット"]').count();
  assert.strictEqual(extraSkillRaceOptionCount, 1);
  await page.locator('.ytar2e-inline-form .ytar2e-button', { hasText: '保存' }).click();
  const closedSkillInlineFormCount = await page.locator('.ytar2e-inline-form').count();
  assert.strictEqual(closedSkillInlineFormCount, 0);
  const savedFreeSkillSource = await page.evaluate(() => window.YTAR2EEquipmentHelper.__test.state.skills.find(item => item.name === 'サンプル防御スキル').source);
  assert.strictEqual(savedFreeSkillSource, '独自称号クラス');

  await page.selectOption('[name="skill-add-preset"]', 'major-magic');
  await page.locator('#ytar2e-panel .ytar2e-button', { hasText: '追加' }).first().click();
  await page.waitForSelector('form.ytar2e-card [name="skill-form-preset"]');
  const skillAddPresetState = await page.evaluate(() => ({
    timing: document.querySelector('form.ytar2e-card [name="timing"]').value,
    roll: document.querySelector('form.ytar2e-card [name="roll"]').value,
    target: document.querySelector('form.ytar2e-card [name="target"]').value,
    range: document.querySelector('form.ytar2e-card [name="range"]').value,
    category: document.querySelector('form.ytar2e-card [name="category"]').value
  }));
  assert.deepStrictEqual(skillAddPresetState, {
    timing: 'メジャー',
    roll: '魔術判定',
    target: '単体',
    range: '20m',
    category: '魔術'
  });
  await page.selectOption('form.ytar2e-card [name="skill-form-preset"]', 'passive');
  const skillFormPresetState = await page.evaluate(() => ({
    timing: document.querySelector('form.ytar2e-card [name="timing"]').value,
    roll: document.querySelector('form.ytar2e-card [name="roll"]').value,
    target: document.querySelector('form.ytar2e-card [name="target"]').value,
    range: document.querySelector('form.ytar2e-card [name="range"]').value,
    cost: document.querySelector('form.ytar2e-card [name="cost"]').value
  }));
  assert.deepStrictEqual(skillFormPresetState, {
    timing: 'パッシブ',
    roll: '',
    target: '自身',
    range: '',
    cost: '0'
  });
  await page.locator('form.ytar2e-card .ytar2e-button', { hasText: 'キャンセル' }).click();

  await page.fill('#ytar2e-panel input[type="search"]', '');
  await waitForPanelSearch(page);
  await page.locator('.ytar2e-filter-panel').evaluate(element => { element.open = true; });
  await page.locator('.ytar2e-filter-group', { hasText: 'タイミング' }).evaluate(element => { element.open = true; });
  await page.locator('[name="filter-timing"][value="DRの直後"]').uncheck();
  const skillBulkAdd = page.locator('.ytar2e-bulk-add', { hasText: '表に入力したスキル' });
  await skillBulkAdd.locator('summary').first().click();
  const skillBulkFirstRow = skillBulkAdd.locator('.ytar2e-sheet-body .ytar2e-sheet-row').first();
  await skillBulkFirstRow.locator('[name="name"]').fill('表追加テストスキル');
  await skillBulkFirstRow.locator('[name="slMax"]').fill('3');
  await skillBulkFirstRow.locator('[name="timing"]').fill('セットアップ');
  await skillBulkFirstRow.locator('[name="roll"]').fill('自動成功');
  await skillBulkFirstRow.locator('[name="target"]').fill('自身');
  await skillBulkFirstRow.locator('[name="range"]').fill('―');
  await skillBulkFirstRow.locator('[name="cost"]').fill('4');
  await skillBulkFirstRow.locator('[name="source"]').fill('種族');
  await skillBulkFirstRow.locator('[name="raceName"]').fill('ヒューリン');
  await skillBulkFirstRow.locator('[name="category"]').fill('自由分類');
  await skillBulkFirstRow.locator('[name="effect"]').fill('表から追加したスキル');
  await skillBulkAdd.locator('.ytar2e-button', { hasText: '表から追加' }).click();
  const skillBulkState = await page.evaluate(() => {
    const item = window.YTAR2EEquipmentHelper.__test.state.skills.find(entry => entry.name === '表追加テストスキル');
    return item && {
      slMax: item.slMax,
      timing: item.timing,
      roll: item.roll,
      target: item.target,
      range: item.range,
      cost: item.cost,
      source: item.source,
      raceName: item.raceName,
      category: item.category,
      effect: item.effect
    };
  });
  assert.deepStrictEqual(skillBulkState, {
    slMax: 3,
    timing: 'セットアップ',
    roll: '自動成功',
    target: '自身',
    range: '―',
    cost: 4,
    source: 'race',
    raceName: 'ヒューリン',
    category: '自由分類',
    effect: '表から追加したスキル'
  });
  await skillBulkAdd.locator('summary').first().click();
  await skillBulkAdd.locator('.ytar2e-json-paste summary').click();
  await skillBulkAdd.locator('.ytar2e-json-paste textarea').fill('[{"name":"JSON追加テストスキル","slMax":"","cost":"2","source":"race","raceName":"ヒューリン","category":"自由分類"}]');
  await skillBulkAdd.locator('.ytar2e-json-paste .ytar2e-button', { hasText: '貼り付け内容を追加' }).click();
  const skillBulkAddedCount = await page.locator('.ytar2e-card-title', { hasText: 'JSON追加テストスキル' }).count();
  assert.strictEqual(skillBulkAddedCount, 1);
  const skillRaceTagCount = await page.locator('.ytar2e-card-meta', { hasText: '種族: ヒューリン' }).count();
  assert.ok(skillRaceTagCount >= 1);

  await page.locator('.ytar2e-kind-button', { hasText: 'アイテム' }).click();
  await page.fill('#ytar2e-panel input[type="search"]', '道具セット');
  await waitForPanelSearch(page);
  const itemPanelResultCount = await page.locator('.ytar2e-card-title', { hasText: 'サンプル道具セット' }).count();
  await page.locator('.ytar2e-filter-panel').evaluate(element => { element.open = true; });
  await page.locator('.ytar2e-filter-group', { hasText: '種別' }).evaluate(element => { element.open = true; });
  await page.locator('[name="filter-type"][value="道具"]').check();
  const itemFilterChipCount = await page.locator('.ytar2e-chip', { hasText: '種別: 道具' }).count();
  assert.strictEqual(itemFilterChipCount, 1);
  await page.locator('.ytar2e-button', { hasText: '所持品へ追加' }).first().click();
  const panelItemApplied = await page.evaluate(() => ({
    items: document.querySelector('[name="items"]').value,
    calcWeightCalls: window.__calcWeightCalls
  }));
  await page.locator('.ytar2e-card .ytar2e-button', { hasText: '収支へ購入反映' }).first().click();
  const itemCashbook = await page.evaluate(() => ({
    value: document.querySelector('[name="cashbook"]').value,
    calcCashCalls: window.__calcCashCalls
  }));
  assert.ok(itemPanelResultCount >= 1, 'side panel should render item results');
  assert.deepStrictEqual(panelItemApplied, {
    items: 'サンプル道具セット: 動作確認用の道具セット風ダミーデータ。実データではありません。 @[5]',
    calcWeightCalls: 1
  });
  assert.deepStrictEqual(itemCashbook, {
    value: 'サンプル片手武器A::-150\nサンプル道具セット::-10',
    calcCashCalls: 2
  });

  await page.locator('#ytar2e-panel .ytar2e-search-panel .ytar2e-add-button', { hasText: '追加' }).click();
  await page.waitForSelector('form.ytar2e-card.ytar2e-item-form');
  await page.selectOption('form.ytar2e-card [name="kind"]', 'mount');
  const mountFormState = await page.evaluate(() => {
    const form = document.querySelector('form.ytar2e-card.ytar2e-item-form');
    return {
      type: form.querySelector('[name="type"]').value,
      mountTypeHidden: form.querySelector('[name="mountType"]').parentElement.hidden,
      storageHidden: form.querySelector('.ytar2e-item-form-storage').hidden
    };
  });
  assert.deepStrictEqual(mountFormState, {
    type: '乗物',
    mountTypeHidden: false,
    storageHidden: true
  });
  await page.selectOption('form.ytar2e-card [name="kind"]', 'item');
  await page.fill('form.ytar2e-card [name="type"]', '収納');
  const storageCapacityFormState = await page.evaluate(() => {
    const form = document.querySelector('form.ytar2e-card.ytar2e-item-form');
    return {
      valuesHidden: form.querySelector('.ytar2e-item-form-values').hidden,
      effectHidden: form.querySelector('.ytar2e-item-form-effect').hidden,
      storageHidden: form.querySelector('.ytar2e-item-form-storage').hidden,
      capacityHidden: form.querySelector('.ytar2e-item-form-storage-capacity').hidden,
      zeroHidden: form.querySelector('.ytar2e-item-form-storage-zero').hidden
    };
  });
  assert.deepStrictEqual(storageCapacityFormState, {
    valuesHidden: false,
    effectHidden: false,
    storageHidden: false,
    capacityHidden: false,
    zeroHidden: true
  });
  await page.selectOption('form.ytar2e-card [name="storageMode"]', 'zeroWeight');
  const storageZeroFormState = await page.evaluate(() => {
    const form = document.querySelector('form.ytar2e-card.ytar2e-item-form');
    return {
      capacityHidden: form.querySelector('.ytar2e-item-form-storage-capacity').hidden,
      zeroHidden: form.querySelector('.ytar2e-item-form-storage-zero').hidden
    };
  });
  assert.deepStrictEqual(storageZeroFormState, {
    capacityHidden: true,
    zeroHidden: false
  });
  await page.locator('form.ytar2e-card .ytar2e-button', { hasText: 'キャンセル' }).click();

  const itemBulkAdd = page.locator('.ytar2e-bulk-add', { hasText: '表に入力した行' });
  await itemBulkAdd.locator('summary').first().click();
  const itemBulkRows = itemBulkAdd.locator('.ytar2e-sheet-body .ytar2e-sheet-row');
  const firstBulkRow = itemBulkRows.nth(0);
  await firstBulkRow.locator('[name="name"]').fill('まとめテスト収納');
  await firstBulkRow.locator('[name="type"]').fill('収納');
  await firstBulkRow.locator('[name="storageMode"]').selectOption('capacity');
  await firstBulkRow.locator('[name="storageCapacity"]').fill('12');
  const secondBulkRow = itemBulkRows.nth(1);
  await secondBulkRow.locator('[name="kind"]').selectOption('mount');
  await secondBulkRow.locator('[name="name"]').fill('まとめテスト乗物');
  await secondBulkRow.locator('[name="mountType"]').fill('大型');
  await secondBulkRow.locator('[name="level"]').fill('―');
  await secondBulkRow.locator('[name="weight"]').fill('―');
  await secondBulkRow.locator('[name="price"]').fill('購入不可');
  await secondBulkRow.locator('[name="effect"]').fill('表から追加した乗物');
  await itemBulkAdd.locator('.ytar2e-button', { hasText: '表から追加' }).click();
  const itemBulkState = await page.evaluate(() => {
    const items = window.YTAR2EEquipmentHelper.__test.state.items;
    const storage = items.find(item => item.name === 'まとめテスト収納');
    const mount = items.find(item => item.name === 'まとめテスト乗物');
    return {
      storage: storage && {
        kind: storage.kind,
        type: storage.type,
        mode: storage.storage.mode,
        capacityBonus: storage.storage.capacityBonus
      },
      mount: mount && {
        kind: mount.kind,
        type: mount.type,
        level: mount.level,
        weight: mount.weight,
        price: mount.price,
        mountType: mount.mountType,
        effect: mount.effect,
        storageMode: mount.storage.mode
      }
    };
  });
  assert.deepStrictEqual(itemBulkState, {
    storage: {
      kind: 'item',
      type: '収納',
      mode: 'capacity',
      capacityBonus: 12
    },
    mount: {
      kind: 'mount',
      type: '乗物',
      level: '―',
      weight: '―',
      price: '購入不可',
      mountType: '大型',
      effect: '表から追加した乗物',
      storageMode: 'none'
    }
  });

  const ownedEditor = page.locator('.ytar2e-bulk-add', { hasText: '現在所持品エディタ' });
  await ownedEditor.locator('summary').click();
  await ownedEditor.locator('.ytar2e-button', { hasText: 'シートから読み込み' }).click();
  const ownedEditorName = await ownedEditor.locator('.ytar2e-owned-row').nth(1).locator('input').nth(0).inputValue();
  const ownedEditorWeight = await ownedEditor.locator('.ytar2e-owned-row').nth(1).locator('input').nth(1).inputValue();
  await ownedEditor.locator('.ytar2e-owned-row').nth(1).locator('[name="memo"]').fill('GUI編集済み');
  await ownedEditor.locator('.ytar2e-button', { hasText: '行追加' }).click();
  await ownedEditor.locator('.ytar2e-owned-row').nth(2).locator('[name="name"]').fill('追加所持品');
  await ownedEditor.locator('.ytar2e-owned-row').nth(2).locator('[name="weight"]').fill('1');
  await ownedEditor.locator('.ytar2e-owned-row').nth(2).locator('.ytar2e-sheet-move').first().click();
  await ownedEditor.locator('.ytar2e-button', { hasText: 'シートへ反映' }).click();
  const ownedEditorApplied = await page.evaluate(() => ({
    items: document.querySelector('[name="items"]').value,
    calcWeightCalls: window.__calcWeightCalls
  }));
  assert.strictEqual(ownedEditorName, 'サンプル道具セット');
  assert.strictEqual(ownedEditorWeight, '5');
  assert.deepStrictEqual(ownedEditorApplied, {
    items: '追加所持品 @[1]\nサンプル道具セット: GUI編集済み @[5]',
    calcWeightCalls: 2
  });

  await page.evaluate(() => localStorage.clear());
  await page.goto(fileUrl(path.join(root, 'test', 'hokanjo-fixture.html')), { waitUntil: 'load' });
  await page.addStyleTag({ path: path.join(root, 'src', 'content.css') });
  await require('./content-loader').inject(page, root);
  await page.waitForSelector('#ytar2e-toggle');
  const hokanjoHelperCount = await page.locator('.ytar2e-hokanjo-name-helper').count();
  assert.strictEqual(hokanjoHelperCount, 6);

  await page.fill('[data-ytar2e-hokanjo-slot="HandR"]', '片手武器');
  await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
  await page.keyboard.press('Enter');
  const hokanjoApplied = await page.evaluate(() => ({
    checked: document.querySelector('[name="IR_Auto_Select"]').checked,
    name: document.querySelector('[name="IR_name"]').value,
    helper: document.querySelector('[data-ytar2e-hokanjo-slot="HandR"]').value,
    span: document.getElementById('IR_Item_name').textContent,
    weight: document.querySelector('[name="IR_weight"]').value,
    price: document.querySelector('[name="IR_price"]').value,
    acc: document.querySelector('[name="BIR1"]').value,
    atk: document.querySelector('[name="BIR2"]').value,
    range: document.querySelector('[name="IR_shatei"]').value,
    type: document.querySelector('[name="IR_type"]').value,
    onlyCls: document.querySelector('[name="IR_only_cls"]').value,
    level: document.querySelector('[name="IR_lv"]').value,
    memo: document.querySelector('[name="IR_memo"]').value,
    battleCalls: window.__chgBattleCalls,
    priceCalls: window.__chgPriceCalls,
    weightCalls: window.__chgWeightCalls
  }));
  assert.deepStrictEqual(hokanjoApplied, {
    checked: true,
    name: 'サンプル片手武器A',
    helper: 'サンプル片手武器A',
    span: 'サンプル片手武器A',
    weight: '6',
    price: '150',
    acc: '-1',
    atk: '7',
    range: '至近',
    type: '長剣',
    onlyCls: '',
    level: '1',
    memo: '動作確認用の片手武器サンプル。実データではありません。 / 価格: 150G',
    battleCalls: 1,
    priceCalls: 1,
    weightCalls: 1
  });

  await page.click('#ytar2e-toggle');
  await page.waitForSelector('#ytar2e-panel.ytar2e-open');
  await page.fill('#ytar2e-panel input[type="search"]', '片手武器');
  await waitForPanelSearch(page);
  await page.locator('.ytar2e-card .ytar2e-button', { hasText: '収支へ購入反映' }).first().click();
  const hokanjoMoney = await page.evaluate(() => ({
    money: document.querySelector('[name="money"]').value,
    priceCalls: window.__chgPriceCalls
  }));
  assert.deepStrictEqual(hokanjoMoney, { money: '350', priceCalls: 2 });

  await page.getByRole('button', { name: '右手の装備入力をリセット', exact: true }).click();
  const hokanjoReset = await page.evaluate(() => ({
    name: document.querySelector('[name="IR_name"]').value,
    helper: document.querySelector('[data-ytar2e-hokanjo-slot="HandR"]').value,
    atk: document.querySelector('[name="BIR2"]').value
  }));
  assert.deepStrictEqual(hokanjoReset, { name: '', helper: '', atk: '' });

  await page.fill('[name="skill_name[]"]', 'サンプル攻撃スキル');
  await page.waitForSelector('#ytar2e-suggest .ytar2e-suggest-row');
  await page.keyboard.press('Enter');
  const hokanjoSkill = await page.evaluate(() => ({
    name: document.getElementsByName('skill_name[]')[0].value,
    lvSelect: document.getElementsByName('S_skill_lv[]')[0].value,
    lvHidden: document.getElementsByName('skill_lv[]')[0].value,
    timing: document.getElementsByName('skill_timing[]')[0].value,
    roll: document.getElementsByName('skill_hantei[]')[0].value,
    target: document.getElementsByName('skill_taisho[]')[0].value,
    range: document.getElementsByName('skill_range[]')[0].value,
    cost: document.getElementsByName('skill_cost[]')[0].value,
    reqd: document.getElementsByName('skill_page[]')[0].value,
    note: document.getElementsByName('skill_memo[]')[0].value,
    source: document.getElementsByName('skill_shozoku[]')[0].value,
    skillLevelCalls: window.__changeSkillLevelCalls
  }));
  assert.deepStrictEqual(hokanjoSkill, {
    name: 'サンプル攻撃スキル',
    lvSelect: '1',
    lvHidden: '1',
    timing: 'メジャー',
    roll: '命中判定',
    target: '単体',
    range: '武器',
    cost: '4',
    reqd: '-',
    note: '動作確認用の攻撃スキル風ダミーテキスト。実データではありません。',
    source: '一般',
    skillLevelCalls: 1
  });

  await page.locator('.ytar2e-kind-button', { hasText: 'アイテム' }).click();
  await page.fill('#ytar2e-panel input[type="search"]', '道具セット');
  await waitForPanelSearch(page);
  await page.locator('.ytar2e-button', { hasText: '所持品へ追加' }).first().click();
  const hokanjoItem = await page.evaluate(() => ({
    name: document.getElementsByName('item_name[]')[0].value,
    weight: document.getElementsByName('item_weight[]')[0].value,
    price: document.getElementsByName('item_price[]')[0].value,
    memo: document.getElementsByName('item_memo[]')[0].value,
    itemWeightCalls: window.__chgItemWeightCalls,
    itemPriceCalls: window.__chgItemPriceCalls
  }));
  await page.locator('.ytar2e-card .ytar2e-button', { hasText: '収支へ購入反映' }).first().click();
  const hokanjoItemMoney = await page.evaluate(() => ({
    money: document.querySelector('[name="money"]').value,
    priceCalls: window.__chgPriceCalls
  }));
  assert.deepStrictEqual(hokanjoItem, {
    name: 'サンプル道具セット',
    weight: '5',
    price: '10',
    memo: '動作確認用の道具セット風ダミーデータ。実データではありません。',
    itemWeightCalls: 1,
    itemPriceCalls: 1
  });
  assert.strictEqual(hokanjoItemMoney.money, '340');
  assert.ok(hokanjoItemMoney.priceCalls >= 5);

  assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); }
}

module.exports = { loadContentApi, checkSyntax, checkPureLogic, checkDataSafety, checkBrowserSmoke };

if (require.main === module) (async () => {
  if (process.env.AR2E_MUTATION) { checkPureLogic(); return; }
  checkSyntax();
  require('./mutation-test')();
  checkPureLogic();
  require('./integrity-test').check(root, loadContentApi());
  require('./integrity-test').checkMutations(root, loadContentApi());
  await checkDataSafety();
  await checkBrowserSmoke();
  console.log('Smoke test passed.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
