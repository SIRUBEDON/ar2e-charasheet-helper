'use strict';


function normalizeInventoryKind(value) {
    const text = normalizeText(value).toLowerCase();
    if (text === 'mount' || text === '乗物') return 'mount';
    return 'item';
  }

function inventoryKindLabel(value) {
    return normalizeInventoryKind(value) === 'mount' ? '乗物' : 'アイテム';
  }

function normalizeStorageMode(value) {
    const text = normalizeText(value).toLowerCase();
    if (text === 'capacity' || text === '携帯可能重量を増やす') return 'capacity';
    if (text === 'zeroweight' || text === '指定アイテムの重量を0扱い') return 'zeroWeight';
    return 'none';
  }

function storageModeLabel(value) {
    const mode = normalizeStorageMode(value);
    const def = STORAGE_MODE_OPTIONS.find(option => option.value === mode);
    return def ? def.label : 'なし';
  }

function normalizeItemMarker(value) {
    const text = normalizeText(value);
    if (!text) return '';
    if (text === '購入不可') return '購入不可';
    if (isDashMarker(text)) return '―';
    return '';
  }

function normalizePositiveIntegerOrMarker(value, fallback, allowMarker) {
    const marker = allowMarker ? normalizeItemMarker(value) : '';
    if (marker && marker !== '購入不可') return marker;
    return toPositiveInteger(value, fallback);
  }

function normalizeNonNegativeIntegerOrMarker(value, allowMarker) {
    const marker = allowMarker ? normalizeItemMarker(value) : '';
    if (marker && marker !== '購入不可') return marker;
    return toNonNegativeInteger(value);
  }

function normalizeInventoryPrice(value) {
    const marker = normalizeItemMarker(value);
    if (marker) return marker;
    return toNonNegativeInteger(value);
  }

function inventoryNumberValue(value) {
    if (normalizeItemMarker(value)) return null;
    if (normalizeText(value) === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  }

function isNumericInventoryValue(value) {
    return inventoryNumberValue(value) != null;
  }

function inventorySortNumber(value, direction = 'asc') {
    const numeric = inventoryNumberValue(value);
    if (numeric != null) return numeric;
    return direction === 'desc' ? -Infinity : Infinity;
  }

function formatInventoryNumber(value) {
    const marker = normalizeItemMarker(value);
    if (marker) return marker;
    return String(toNonNegativeInteger(value));
  }

function formatInventoryLevel(value) {
    const marker = normalizeItemMarker(value);
    if (marker && marker !== '購入不可') return marker;
    return String(toPositiveInteger(value, 1));
  }

function formatInventoryPrice(value) {
    const marker = normalizeItemMarker(value);
    if (marker) return marker;
    return `${toNonNegativeInteger(value)}G`;
  }

function createBlankInventoryItem() {
    return stampNewRecord({
      id: generateId(),
      kind: 'item',
      name: '',
      type: '',
      level: 1,
      weight: 0,
      price: 0,
      mountType: '',
      effect: '',
      storage: {
        mode: 'none',
        capacityBonus: 0,
        targetType: '',
        maxItemWeight: 0,
        maxCount: 0,
        note: ''
      }
    });
  }

function createBlankInventoryPreset() {
    return stampNewRecord({
      id: generateId(),
      name: '',
      itemIds: [],
      itemNames: [],
      note: ''
    });
  }

function normalizeStorageInfo(rawStorage) {
    const raw = rawStorage && typeof rawStorage === 'object' && !Array.isArray(rawStorage) ? rawStorage : {};
    return {
      mode: normalizeStorageMode(raw.mode),
      capacityBonus: toNonNegativeInteger(raw.capacityBonus),
      targetType: normalizeText(raw.targetType),
      maxItemWeight: toNonNegativeInteger(raw.maxItemWeight),
      maxCount: toNonNegativeInteger(raw.maxCount),
      note: String(raw.note ?? '')
    };
  }

function normalizeLinkInfo(rawLink, rawItem) {
    const raw = rawLink && typeof rawLink === 'object' && !Array.isArray(rawLink) ? rawLink : {};
    return {
      tag: normalizeText(raw.tag),
      threshold: toNonNegativeInteger(raw.threshold),
      effect: String(raw.effect ?? '')
    };
  }

function normalizePresetRefs(value) {
    if (Array.isArray(value)) return uniqueValues(value);
    const text = normalizeText(value);
    if (!text) return [];
    return uniqueValues(parseDelimitedRows(text).flat());
  }

function normalizeItemPreset(raw, index, warnings) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings.push(`presets[${index}] がオブジェクトではないため空データに置換しました`);
      raw = {};
    }
    const preset = createBlankInventoryPreset();
    preset.id = normalizeText(raw.id) || generateId();
    preset.name = String(raw.name ?? '');
    preset.itemIds = normalizePresetRefs(raw.itemIds);
    preset.itemNames = normalizePresetRefs(raw.itemNames);
    preset.note = String(raw.note ?? '');
    return stampExistingRecord(preset, raw);
  }

function normalizeInventoryItem(raw, index, warnings) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings.push(`items[${index}] がオブジェクトではないため空データに置換しました`);
      raw = {};
    }

    const item = createBlankInventoryItem();
    item.id = normalizeText(raw.id) || generateId();
    item.kind = normalizeInventoryKind(raw.kind);
    item.name = String(raw.name ?? '');
    item.type = normalizeText(raw.type);
    if (!item.type && item.kind === 'mount') item.type = '乗物';
    item.level = normalizePositiveIntegerOrMarker(raw.level, 1, item.kind === 'mount');
    item.weight = normalizeNonNegativeIntegerOrMarker(raw.weight, item.kind === 'mount');
    item.price = normalizeInventoryPrice(raw.price);
    item.mountType = normalizeText(raw.mountType);
    item.effect = String(raw.effect ?? '');
    item.storage = normalizeStorageInfo(raw.storage);
    return stampExistingRecord(item, raw);
  }

function migrateStorageV0ToV1(storage) {
    const raw = storage && typeof storage === 'object' && !Array.isArray(storage) ? storage : {};
    return {
      ...raw,
      mode: raw.mode ?? raw.type,
      capacityBonus: raw.capacityBonus ?? raw.capacity ?? raw.weightBonus,
      targetType: raw.targetType ?? raw.target,
      maxItemWeight: raw.maxItemWeight ?? raw.maxWeight ?? raw.itemWeight,
      maxCount: raw.maxCount ?? raw.count ?? raw.capacityCount,
      note: raw.note ?? raw.memo
    };
  }

function migrateItemV0ToV1(raw, warnings) {
    let itemsRaw;
    let presetsRaw = [];
    if (Array.isArray(raw)) {
      itemsRaw = raw;
      warnings.push('配列のみの旧形式を schemaVersion: 1 形式として読み込みました');
    } else if (raw && typeof raw === 'object' && Array.isArray(raw.items)) {
      itemsRaw = raw.items;
      presetsRaw = Array.isArray(raw.presets) ? raw.presets : [];
      warnings.push('schemaVersion 未指定のアイテムJSONを schemaVersion: 1 形式として読み込みました');
    } else {
      throw new Error('JSONは { "schemaVersion": 2, "items": [...] } 形式である必要があります');
    }
    return {
      ...(!Array.isArray(raw) ? raw : {}),
      schemaVersion: 1,
      items: itemsRaw.map(entry => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
        const migrated = { ...entry };
        if (migrated.kind == null) migrated.kind = entry.itemKind;
        if (migrated.level == null) migrated.level = entry.lv;
        if (migrated.mountType == null) migrated.mountType = entry.size;
        if (migrated.effect == null) migrated.effect = entry.note ?? entry.memo;
        migrated.storage = migrateStorageV0ToV1(entry.storage);
        return migrated;
      }),
      presets: presetsRaw.map(entry => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
        const migrated = { ...entry };
        if (migrated.name == null) migrated.name = entry.title;
        if (migrated.itemIds == null) migrated.itemIds = entry.items ?? entry.ids;
        if (migrated.itemNames == null) migrated.itemNames = entry.names;
        if (migrated.note == null) migrated.note = entry.memo;
        return migrated;
      })
    };
  }

function migrateItemV1ToV2(raw) {
    if (!Array.isArray(raw.items)) throw new Error('items の配列が必要です。元データは変更していません。');
    raw = { ...raw, ...migrateItemV0ToV1(raw, []) };
    return {
      ...raw,
      schemaVersion: 2,
      items: Array.isArray(raw.items) ? raw.items : [],
      presets: Array.isArray(raw.presets) ? raw.presets : []
    };
  }

function migrateItemDocument(rawInput, warnings) {
    let raw = parseInputDocument(rawInput);
    let version = documentSchemaVersion(raw);
    if (version === 0) {
      raw = migrateItemV0ToV1(raw, warnings);
      version = 1;
    }
    if (version === 1) {
      raw = migrateItemV1ToV2(raw);
      version = 2;
    }
    if (version !== CURRENT_SCHEMA_VERSION || !raw || typeof raw !== 'object' || !Array.isArray(raw.items)) {
      throw new Error('JSONは { "schemaVersion": 2, "items": [...] } 形式である必要があります');
    }
    return raw;
  }

function resolvePresetReferences(presets, items) {
    const byName = new Map();
    const idSet = new Set();
    for (const item of items || []) {
      const id = normalizeText(item.id);
      const name = normalizeText(item.name);
      if (id) idSet.add(id);
      if (name && id && !byName.has(name)) byName.set(name, id);
    }
    return (presets || []).map(preset => {
      const itemIds = [];
      const seenIds = new Set();
      const unresolvedNames = [];
      for (const id of normalizePresetRefs(preset.itemIds)) {
        if (!id || seenIds.has(id)) continue;
        itemIds.push(id);
        seenIds.add(id);
      }
      for (const name of normalizePresetRefs(preset.itemNames)) {
        const resolvedId = idSet.has(name) ? name : byName.get(name);
        if (resolvedId) {
          if (!seenIds.has(resolvedId)) {
            itemIds.push(resolvedId);
            seenIds.add(resolvedId);
          }
        } else {
          unresolvedNames.push(name);
        }
      }
      return {
        ...preset,
        itemIds,
        itemNames: uniqueValues(unresolvedNames)
      };
    });
  }

function normalizeItemDocument(input, options = {}) {
    const warnings = [];
    const migrated = migrateItemDocument(input, warnings);
    if (migrated.presets != null && !Array.isArray(migrated.presets)) throw new Error('presetsは配列で指定してください。');
    const itemsRaw = migrated.items;
    validateRecords(itemsRaw, 'items', options);
    const presetsRaw = migrated.presets || [];

    const usedIds = new Set();
    const items = itemsRaw.map((entry, index) => {
      const item = normalizeInventoryItem(entry, index, warnings);
      if (usedIds.has(item.id)) {
        warnings.push(`items[${index}].id が重複していたため再生成しました`);
        item.id = generateId();
      }
      usedIds.add(item.id);
      return item;
    });

    const usedPresetIds = new Set();
    const presets = presetsRaw.map((entry, index) => {
      const preset = normalizeItemPreset(entry, index, warnings);
      if (usedPresetIds.has(preset.id)) {
        warnings.push(`presets[${index}].id が重複していたため再生成しました`);
        preset.id = generateId();
      }
      usedPresetIds.add(preset.id);
      return preset;
    });

    const resolvedPresets = resolvePresetReferences(presets, items);

    return {
      document: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        meta: clone(migrated.meta || {}),
        items,
        presets: resolvedPresets
      },
      warnings
    };
  }
