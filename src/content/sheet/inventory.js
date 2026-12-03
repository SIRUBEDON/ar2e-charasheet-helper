'use strict';


function composeInventoryItemMemo(item) {
    if (!item) return '';
    const storage = storageInfo(item);
    const lines = [];
    if (normalizeText(item.effect)) lines.push(String(item.effect));
    if (storageModeLabel(storage.mode) !== 'なし') lines.push(`収納: ${storageModeLabel(storage.mode)}`);
    if (toNonNegativeInteger(storage.capacityBonus) > 0) lines.push(`収納重量+${toNonNegativeInteger(storage.capacityBonus)}`);
    if (normalizeText(storage.targetType)) lines.push(`収納対象: ${storage.targetType}`);
    if (toNonNegativeInteger(storage.maxItemWeight) > 0) lines.push(`単体重量上限: ${toNonNegativeInteger(storage.maxItemWeight)}`);
    if (toNonNegativeInteger(storage.maxCount) > 0) lines.push(`収納個数上限: ${toNonNegativeInteger(storage.maxCount)}`);
    if (normalizeText(storage.note)) lines.push(String(storage.note));
    return lines.join('\n');
  }

function composeInventoryItemLine(item) {
    const name = (normalizeText(item && item.name) || 'アイテム').replace(/[\r\n]+/g, ' ');
    const memo = composeInventoryItemMemo(item).split(/\n+/).filter(Boolean).join(' / ');
    const suffix = memo ? `: ${memo}` : '';
    const weight = inventoryNumberValue(item && item.weight);
    const weightSuffix = weight != null ? ` @[${Math.max(0, weight)}]` : '';
    return `${name}${suffix}${weightSuffix}`;
  }

function appendInventoryItemToYutorize(item, rootDocument = document, targetWindow = window) {
    const itemsField = getField(rootDocument, 'items');
    if (!itemsField || !item) return false;
    if (/[:：]/.test(item.name)) showToast('シート側で名前とメモの区切りがずれることがあります。');
    const line = composeInventoryItemLine(item);
    const current = String(itemsField.value || '').trimEnd();
    itemsField.value = current ? `${current}\n${line}` : line;
    itemsField.dispatchEvent(new Event('input', { bubbles: true }));
    itemsField.dispatchEvent(new Event('change', { bubbles: true }));
    callWindowFunction(targetWindow, 'calcWeight');
    return true;
  }

function hokanjoInventoryTargets(rootDocument) {
    return getFields(rootDocument, 'item_name[]').map((_, index) => ({ system: 'hokanjo', kind: 'item', index }));
  }

function findEmptyHokanjoInventoryTarget(rootDocument) {
    return hokanjoInventoryTargets(rootDocument).find(target => {
      const field = getFieldAt(rootDocument, 'item_name[]', target.index);
      return field && !normalizeText(field.value);
    }) || null;
  }

function ensureHokanjoInventoryTarget(rootDocument = document, targetWindow = window) {
    let target = findEmptyHokanjoInventoryTarget(rootDocument);
    if (target) return target;
    callWindowFunction(targetWindow, 'addLineItem');
    target = findEmptyHokanjoInventoryTarget(rootDocument);
    return target;
  }

function setHokanjoInventoryField(rootDocument, target, fieldName, value) {
    return setElementValue(getFieldAt(rootDocument, fieldName, target.index || 0), value);
  }

function callHokanjoInventoryCalculators(targetWindow = window) {
    callWindowFunction(targetWindow, 'chgItemWeight');
    callWindowFunction(targetWindow, 'chgItemPrice');
    callWindowFunction(targetWindow, 'chgWeight');
    callWindowFunction(targetWindow, 'chgPrice');
    callWindowFunction(targetWindow, 'cE');
  }

function applyInventoryItemToHokanjoTarget(item, target, rootDocument = document, targetWindow = window) {
    if (!item || !target || target.system !== 'hokanjo') return false;
    let wrote = false;
    wrote = setHokanjoInventoryField(rootDocument, target, 'item_name[]', item.name) || wrote;
    wrote = setHokanjoInventoryField(rootDocument, target, 'item_weight[]', formatInventoryNumber(item.weight)) || wrote;
    wrote = setHokanjoInventoryField(rootDocument, target, 'item_price[]', normalizeItemMarker(item.price) ? normalizeItemMarker(item.price) : toNonNegativeInteger(item.price)) || wrote;
    wrote = setHokanjoInventoryField(rootDocument, target, 'item_memo[]', composeInventoryItemMemo(item)) || wrote;
    const typeField = getFieldAt(rootDocument, 'item_type[]', target.index || 0);
    if (typeField) {
      wrote = setElementValue(typeField, item.type) || wrote;
    }
    if (wrote) {
      callHokanjoInventoryCalculators(targetWindow);
    }
    return wrote;
  }

function applyInventoryItemToSheet(item, rootDocument = document, targetWindow = window) {
    if (isHokanjoSheet(rootDocument)) {
      const target = ensureHokanjoInventoryTarget(rootDocument, targetWindow);
      return target ? applyInventoryItemToHokanjoTarget(item, target, rootDocument, targetWindow) : false;
    }
    return appendInventoryItemToYutorize(item, rootDocument, targetWindow);
  }

function resolvePresetItems(preset, items = state.items) {
    const ids = normalizePresetRefs(preset?.itemIds);
    const names = normalizePresetRefs(preset?.itemNames);
    const byId = new Map();
    const byName = new Map();
    for (const item of items || []) {
      const id = normalizeText(item.id);
      const name = normalizeText(item.name);
      if (id && !byId.has(id)) byId.set(id, item);
      if (name && !byName.has(name)) byName.set(name, item);
    }
    const resolved = [];
    const seen = new Set();
    for (const id of ids) {
      const item = byId.get(id);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      resolved.push(item);
    }
    for (const name of names) {
      const item = byId.get(name) || byName.get(name);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      resolved.push(item);
    }
    return resolved;
  }

function applyInventoryItemsToSheet(items, rootDocument = document, targetWindow = window) {
    let count = 0;
    for (const item of items || []) {
      if (applyInventoryItemToSheet(item, rootDocument, targetWindow)) count += 1;
    }
    return count;
  }

function createOwnedItemRow(data = {}) {
    return {
      id: generateId(),
      name: String(data.name ?? ''),
      weight: normalizeText(data.weight),
      price: normalizeText(data.price),
      memo: String(data.memo ?? '')
    };
  }

function parseYutorizeInventoryLine(line) {
    const raw = String(line ?? '').trim();
    if (!raw) return { ...createOwnedItemRow(), originalLine: String(line ?? ''), originalFields: ['', '', '', ''] };
    const weightMatch = raw.match(/\s*@\[([^\]]*)\]\s*$/);
    const weight = weightMatch ? normalizeText(weightMatch[1]) : '';
    const withoutWeight = weightMatch ? raw.slice(0, weightMatch.index).trim() : raw;
    const split = withoutWeight.match(/^(.*?)[：:]\s*(.*)$/);
    if (split) {
      return createOwnedItemRow({
        name: split[1].trim(),
        weight,
        memo: split[2].trim()
      });
    }
    return createOwnedItemRow({
      name: withoutWeight,
      weight,
      memo: ''
    });
  }

function readOwnedItemsFromYutorize(rootDocument = document) {
    const field = getField(rootDocument, 'items');
    if (!field) return null;
    return String(field.value || '')
      .split(/\r?\n/)
      .map(line => {
        const row = parseYutorizeInventoryLine(line);
        row.originalLine = line;
        row.originalFields = [row.name, row.weight, row.price, row.memo];
        return row;
      })
      .filter(Boolean);
  }

function serializeYutorizeInventoryRows(rows) {
    return rows
      .map(row => {
        if (row.originalFields && JSON.stringify(row.originalFields) === JSON.stringify([row.name, row.weight, row.price, row.memo])) return row.originalLine;
        const name = normalizeText(row.name);
        if (!name) return '';
        if (/[\r\n:：]/.test(name) || /[\r\n\[\]]/.test(String(row.weight))) throw new Error('名称の改行・コロンと重量の括弧を確認してください。');
        if (normalizeText(row.price)) throw new Error('価格はメモ欄に記入してください。');
        const memo = normalizeText(row.memo).replace(/[\r\n]+/g, ' / ');
        const weight = normalizeText(row.weight);
        const memoPart = memo ? `: ${memo}` : '';
        const weightPart = weight ? ` @[${weight}]` : '';
        return `${name}${memoPart}${weightPart}`;
      })
      .join('\n');
  }

function readOwnedItemsFromHokanjo(rootDocument = document) {
    if (!isHokanjoSheet(rootDocument)) return null;
    const names = getFields(rootDocument, 'item_name[]');
    if (names.length === 0) return [];
    return names.map((field, index) => createOwnedItemRow({
      name: field.value,
      weight: getFieldAt(rootDocument, 'item_weight[]', index)?.value || '',
      price: getFieldAt(rootDocument, 'item_price[]', index)?.value || '',
      memo: getFieldAt(rootDocument, 'item_memo[]', index)?.value || ''
    }));
  }

function readOwnedItemsFromSheet(rootDocument = document) {
    return readOwnedItemsFromHokanjo(rootDocument) || readOwnedItemsFromYutorize(rootDocument) || [];
  }

function ensureHokanjoInventoryRows(count, rootDocument = document, targetWindow = window) {
    while (getFields(rootDocument, 'item_name[]').length < count) {
      const before = getFields(rootDocument, 'item_name[]').length;
      callWindowFunction(targetWindow, 'addLineItem');
      if (getFields(rootDocument, 'item_name[]').length <= before) break;
    }
  }

function writeOwnedItemsToHokanjo(rows, rootDocument = document, targetWindow = window) {
    if (!isHokanjoSheet(rootDocument)) return false;
    ensureHokanjoInventoryRows(rows.length, rootDocument, targetWindow);
    const existingCount = getFields(rootDocument, 'item_name[]').length;
    if (existingCount < rows.length) throw new Error('所持品の行を増やせませんでした。シート側で必要な行を追加してから反映してください。');
    let wrote = false;
    for (let index = 0; index < existingCount; index += 1) {
      const row = rows[index] || createOwnedItemRow();
      wrote = setElementValue(getFieldAt(rootDocument, 'item_name[]', index), row.name) || wrote;
      wrote = setElementValue(getFieldAt(rootDocument, 'item_weight[]', index), row.weight) || wrote;
      wrote = setElementValue(getFieldAt(rootDocument, 'item_price[]', index), row.price) || wrote;
      wrote = setElementValue(getFieldAt(rootDocument, 'item_memo[]', index), row.memo) || wrote;
    }
    if (wrote) callHokanjoInventoryCalculators(targetWindow);
    return wrote;
  }

function writeOwnedItemsToYutorize(rows, rootDocument = document, targetWindow = window) {
    const field = getField(rootDocument, 'items');
    if (!field) return false;
    field.value = serializeYutorizeInventoryRows(rows);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    callWindowFunction(targetWindow, 'calcWeight');
    return true;
  }

function writeOwnedItemsToSheet(rows, rootDocument = document, targetWindow = window) {
    if (isHokanjoSheet(rootDocument)) {
      return writeOwnedItemsToHokanjo(rows, rootDocument, targetWindow);
    }
    return writeOwnedItemsToYutorize(rows, rootDocument, targetWindow);
  }

function ownedItemsSignature(rows) {
    return JSON.stringify(rows.map(({ id, ...row }) => row));
  }
