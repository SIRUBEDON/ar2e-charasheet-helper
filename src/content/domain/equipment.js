'use strict';


function normalizeRange(value) {
    const text = normalizeText(value);
    if (!text || isDashMarker(text)) return '―';
    return text;
  }

function normalizeType(value) {
    const text = normalizeText(value);
    if (text === '魔道銃') return '魔導銃';
    return text;
  }

function normalizeSlots(value, warnings, index) {
    let rawSlots = value;
    if (typeof rawSlots === 'string') {
      rawSlots = rawSlots.split(/[,\s]+/);
    }
    if (!Array.isArray(rawSlots)) return [];

    const seen = new Set();
    const slots = [];
    for (const slot of rawSlots) {
      const normalized = Object.keys(SLOT_DEFS).find(key => key.toLowerCase() === normalizeText(slot).toLowerCase()) || normalizeText(slot);
      if (Object.hasOwn(SLOT_DEFS, normalized) && !seen.has(normalized)) {
        seen.add(normalized);
        slots.push(normalized);
      } else if (normalized) {
        warnings.push(`equipment[${index}].slots に未対応の値 "${normalized}" がありました`);
      }
    }
    return slots;
  }

function createBlankItem() {
    return stampNewRecord({
      id: generateId(),
      name: '',
      slots: ['HandR', 'HandL'],
      region: '',
      equipLevel: 1,
      weight: 0,
      acc: 0,
      atk: 0,
      eva: 0,
      def: 0,
      mdef: 0,
      ini: 0,
      move: 0,
      price: 0,
      range: '―',
      type: '',
      usage: '',
      magicItem: false,
      classRestriction: '',
      note: '',
      effectMemo: '',
      link: {
        tag: '',
        threshold: 0,
        effect: ''
      }
    });
  }

function normalizeEquipmentItem(raw, index, warnings) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings.push(`equipment[${index}] がオブジェクトではないため空データに置換しました`);
      raw = {};
    }

    const item = createBlankItem();
    item.id = normalizeText(raw.id) || generateId();
    item.name = String(raw.name ?? '');
    item.slots = normalizeSlots(raw.slots, warnings, index);
    item.region = normalizeText(raw.region);
    const rawEquipLevel = raw.equipLevel;
    if (rawEquipLevel != null && normalizeText(rawEquipLevel) !== '') {
      item.equipLevel = toNonNegativeInteger(rawEquipLevel);
    }
    for (const key of NUMERIC_FIELDS) {
      item[key] = toInteger(raw[key]);
    }
    item.range = normalizeRange(raw.range);
    item.type = normalizeType(raw.type);
    item.usage = String(raw.usage ?? '');
    item.magicItem = normalizeBoolean(raw.magicItem ?? raw.magic ?? raw.isMagic);
    item.classRestriction = String(raw.classRestriction ?? '');
    item.note = String(raw.note ?? '');
    item.effectMemo = String(raw.effectMemo ?? '');
    item.link = normalizeLinkInfo(raw.link, raw);

    if (raw.type === '魔道銃') {
      warnings.push(`equipment[${index}].type "魔道銃" を "魔導銃" に正規化しました`);
    }
    return stampExistingRecord(item, raw);
  }

function parseInputDocument(input) {
    let raw = input;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (_) { throw new Error('JSONの形式が正しくありません。内容を確認してください。'); }
    }
    return raw;
  }

function documentSchemaVersion(raw) {
    if (Array.isArray(raw)) return 0;
    let value = raw && raw.schemaVersion;
    if (value == null || value === '') return 0;
    if (typeof value === 'string' && value.trim() !== '') value = Number(value);
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new Error('schemaVersionは0以上の整数で指定してください。');
    return value;
  }

function migrateEquipmentV0ToV1(raw, warnings) {
    let equipmentRaw;
    if (Array.isArray(raw)) {
      equipmentRaw = raw;
      warnings.push('配列のみの旧形式を schemaVersion: 1 形式として読み込みました');
    } else if (raw && typeof raw === 'object' && Array.isArray(raw.equipment)) {
      equipmentRaw = raw.equipment;
      warnings.push('schemaVersion 未指定の装備JSONを schemaVersion: 1 形式として読み込みました');
    } else {
      throw new Error('JSONは { "schemaVersion": 2, "equipment": [...] } 形式である必要があります');
    }
    return {
      ...(!Array.isArray(raw) ? raw : {}),
      schemaVersion: 1,
      equipment: equipmentRaw.map(entry => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
        const migrated = { ...entry };
        if (migrated.equipLevel == null) migrated.equipLevel = entry.equipmentLevel ?? entry.requiredLevel ?? entry.level ?? entry.cl;
        if (migrated.region == null) migrated.region = entry.area ?? entry.world;
        if (migrated.classRestriction == null) {
          migrated.classRestriction = entry.classLimit ?? entry.onlyClass ?? entry.onlyClasses ?? entry.requiredClass;
        }
        if (migrated.effectMemo == null) migrated.effectMemo = entry.effect;
        const link = entry.link && typeof entry.link === 'object' && !Array.isArray(entry.link) ? { ...entry.link } : {};
        if (link.tag == null) link.tag = entry.linkTag ?? entry.linkItem ?? entry.linkName ?? link.name;
        if (link.threshold == null) link.threshold = entry.linkThreshold ?? entry.linkCount ?? link.count ?? link.requiredCount;
        if (link.effect == null) link.effect = entry.linkEffect ?? link.note ?? link.memo;
        if (normalizeText(link.tag) || normalizeText(link.threshold) || normalizeText(link.effect)) migrated.link = link;
        return migrated;
      })
    };
  }

function migrateEquipmentV1ToV2(raw) {
    if (!Array.isArray(raw.equipment)) throw new Error('equipment の配列が必要です。元データは変更していません。');
    raw = { ...raw, ...migrateEquipmentV0ToV1(raw, []) };
    return {
      ...raw,
      schemaVersion: 2,
      equipment: Array.isArray(raw.equipment) ? raw.equipment : []
    };
  }

function migrateEquipmentDocument(rawInput, warnings) {
    let raw = parseInputDocument(rawInput);
    let version = documentSchemaVersion(raw);
    if (version === 0) {
      raw = migrateEquipmentV0ToV1(raw, warnings);
      version = 1;
    }
    if (version === 1) {
      raw = migrateEquipmentV1ToV2(raw);
      version = 2;
    }
    if (version !== CURRENT_SCHEMA_VERSION || !raw || typeof raw !== 'object' || !Array.isArray(raw.equipment)) {
      throw new Error('JSONは { "schemaVersion": 2, "equipment": [...] } 形式である必要があります');
    }
    return raw;
  }

function normalizeDocument(input, options = {}) {
    const warnings = [];
    const migrated = migrateEquipmentDocument(input, warnings);
    const equipmentRaw = migrated.equipment;
    validateRecords(equipmentRaw, 'equipment', options);

    const usedIds = new Set();
    const equipment = equipmentRaw.map((entry, index) => {
      const item = normalizeEquipmentItem(entry, index, warnings);
      if (usedIds.has(item.id)) {
        warnings.push(`equipment[${index}].id が重複していたため再生成しました`);
        item.id = generateId();
      }
      usedIds.add(item.id);
      return item;
    });

    return {
      document: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        meta: clone(migrated.meta || {}),
        equipment
      },
      warnings
    };
  }
