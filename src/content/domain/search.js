'use strict';

const textCollator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const preciseTextCollator = new Intl.Collator('ja', { numeric: true, sensitivity: 'variant' });


function slotLabel(slot) {
    return Object.hasOwn(SLOT_DEFS, slot) ? SLOT_DEFS[slot].label : slot;
  }



function searchTargetSlots(target) {
    if (target === 'all') return [];
    if (Object.hasOwn(SLOT_DEFS, target)) return [target];
    const def = SEARCH_TARGETS.find(entry => entry.value === target);
    return def && Array.isArray(def.slots) ? def.slots : [];
  }

function formatSlotsLabel(slots) {
    if (!Array.isArray(slots) || slots.length === 0) return '全枠';
    if (slots.length === 2 && slots.includes('HandR') && slots.includes('HandL')) {
      return '右手/左手';
    }
    return slots.map(slotLabel).join(', ');
  }

function isCompatible(item, slot) {
    if (!slot || !SLOT_DEFS[slot]) return true;
    if (!Array.isArray(item.slots) || item.slots.length === 0) return true;
    return item.slots.includes(slot);
  }

function isCompatibleWithTarget(item, target) {
    const slots = searchTargetSlots(target);
    if (slots.length === 0) return true;
    return slots.some(slot => isCompatible(item, slot));
  }

function itemSearchText(item) {
    const labels = Array.isArray(item.slots) ? item.slots.map(slotLabel).join(' ') : '';
    const link = linkInfo(item);
    return [
      item.name,
      item.type,
      item.usage,
      item.region,
      item.range,
      item.equipLevel,
      item.classRestriction,
      equipmentDescription(item),
      normalizeBoolean(item.magicItem) ? 'マジックアイテム magic' : '',
      link.tag,
      link.threshold,
      link.effect,
      labels
    ].join(' ').toLowerCase();
  }

function compareText(a, b) {
    const left = normalizeText(a), right = normalizeText(b);
    return textCollator.compare(left, right) || preciseTextCollator.compare(left, right);
  }

function compareNumber(a, b) {
    return (Number.isFinite(Number(a)) ? Number(a) : 0) - (Number.isFinite(Number(b)) ? Number(b) : 0);
  }

function compareFavorite(kind, a, b) {
    return Number(isFavorite(kind, b.id)) - Number(isFavorite(kind, a.id));
  }

function compareByIndex(a, b) {
    return a.index - b.index;
  }

function compareCreatedAt(a, b) {
    const aTime = Date.parse(a.item && a.item.createdAt);
    const bTime = Date.parse(b.item && b.item.createdAt);
    const aValid = Number.isFinite(aTime);
    const bValid = Number.isFinite(bTime);
    if (aValid && bValid && aTime !== bTime) return aTime - bTime;
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;
    return compareByIndex(a, b);
  }

function skillTimingRank(value) {
    const text = normalizeText(value);
    const index = SKILL_TIMINGS.indexOf(text);
    return index >= 0 ? index : SKILL_TIMINGS.length + 1;
  }

function compareEquipmentDefault(a, b) {
    return compareText(a.item.type, b.item.type)
      || compareNumber(a.item.equipLevel, b.item.equipLevel)
      || compareNumber(a.item.price, b.item.price)
      || compareText(a.item.name, b.item.name)
      || compareByIndex(a, b);
  }

function sortEquipmentItems(equipment, sortKey = state.equipmentSort) {
    const decorated = equipment.map((item, index) => ({ item, index }));
    decorated.sort((a, b) => {
      switch (sortKey) {
        case 'favorite':
          return compareFavorite('equipment', a.item, b.item) || compareEquipmentDefault(a, b);
        case 'nameAsc':
          return compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'nameDesc':
          return compareText(b.item.name, a.item.name) || compareByIndex(a, b);
        case 'typeName':
          return compareText(a.item.type, b.item.type) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'levelAsc':
          return compareNumber(a.item.equipLevel, b.item.equipLevel) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'levelDesc':
          return compareNumber(b.item.equipLevel, a.item.equipLevel) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'priceAsc':
          return compareNumber(a.item.price, b.item.price) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'priceDesc':
          return compareNumber(b.item.price, a.item.price) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'addedNew':
          return compareCreatedAt(b, a);
        case 'addedOld':
          return compareCreatedAt(a, b);
        case 'typeLevelPrice':
        default:
          return compareEquipmentDefault(a, b);
      }
    });
    return decorated.map(entry => entry.item);
  }

function compareSkillDefault(a, b) {
    return compareText(skillSourceLabel(a.item.source), skillSourceLabel(b.item.source))
      || compareText(a.item.raceName, b.item.raceName)
      || (skillTimingRank(a.item.timing) - skillTimingRank(b.item.timing))
      || compareNumber(skillMaxLevel(a.item), skillMaxLevel(b.item))
      || compareText(a.item.name, b.item.name)
      || compareByIndex(a, b);
  }

function sortSkillItems(skills, sortKey = state.skillSort) {
    const decorated = skills.map((item, index) => ({ item, index }));
    decorated.sort((a, b) => {
      switch (sortKey) {
        case 'favorite':
          return compareFavorite('skill', a.item, b.item) || compareSkillDefault(a, b);
        case 'nameAsc':
          return compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'nameDesc':
          return compareText(b.item.name, a.item.name) || compareByIndex(a, b);
        case 'timingLvName':
          return (skillTimingRank(a.item.timing) - skillTimingRank(b.item.timing))
            || compareNumber(skillMaxLevel(a.item), skillMaxLevel(b.item))
            || compareText(a.item.name, b.item.name)
            || compareByIndex(a, b);
        case 'lvAsc':
          return compareNumber(skillMaxLevel(a.item), skillMaxLevel(b.item)) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'lvDesc':
          return compareNumber(skillMaxLevel(b.item), skillMaxLevel(a.item)) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'costAsc':
          return compareNumber(a.item.cost, b.item.cost) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'costDesc':
          return compareNumber(b.item.cost, a.item.cost) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'addedNew':
          return compareCreatedAt(b, a);
        case 'addedOld':
          return compareCreatedAt(a, b);
        case 'sourceTimingLvName':
        default:
          return compareSkillDefault(a, b);
      }
    });
    return decorated.map(entry => entry.item);
  }

function filterEquipment(equipment, query, slot, sorted = true) {
    const terms = searchFold(query).split(/\s+/).filter(Boolean);
    const filtered = equipment
      .filter(item => isCompatibleWithTarget(item, slot))
      .filter(item => {
        if (terms.length === 0) return true;
        const haystack = searchFold(itemSearchText(item));
        return terms.every(term => haystack.includes(term));
      });
    return sorted ? sortEquipmentItems(filtered) : filtered;
  }

function skillSourceLabel(source) {
    const text = normalizeText(source);
    return Object.hasOwn(SKILL_SOURCE_LABELS, text) ? SKILL_SOURCE_LABELS[text] : text;
  }

function skillSourceInputValue(source) {
    const normalized = normalizeSkillSource(source);
    return normalized ? skillSourceLabel(normalized) : '';
  }

function skillSearchText(item) {
    return [
      item.name,
      item.timing,
      item.roll,
      item.target,
      item.range,
      item.reqd,
      item.source,
      skillSourceLabel(item.source),
      item.raceName,
      item.category,
      item.effect
    ].filter(Boolean).join(' ').toLowerCase();
  }

function filterSkills(skills, query, sorted = true) {
    const terms = searchFold(query).split(/\s+/).filter(Boolean);
    const filtered = skills
      .filter(item => {
        if (terms.length === 0) return true;
        const haystack = searchFold(skillSearchText(item));
        return terms.every(term => haystack.includes(term));
      });
    return sorted ? sortSkillItems(filtered) : filtered;
  }

function storageInfo(item) {
    return item && item.storage && typeof item.storage === 'object' ? item.storage : normalizeStorageInfo(null);
  }

function linkInfo(item) {
    return item && item.link && typeof item.link === 'object' ? normalizeLinkInfo(item.link, item) : normalizeLinkInfo(null, item);
  }

function hasLinkInfo(item) {
    const link = linkInfo(item);
    return Boolean(normalizeText(link.tag) || normalizeText(link.effect) || toNonNegativeInteger(link.threshold) > 0);
  }

function itemStorageMode(item) {
    return normalizeStorageMode(storageInfo(item).mode);
  }

function itemStorageCapacity(item) {
    return toNonNegativeInteger(storageInfo(item).capacityBonus);
  }

function itemStorageMaxCount(item) {
    return toNonNegativeInteger(storageInfo(item).maxCount);
  }

function inventorySearchText(item) {
    const storage = storageInfo(item);
    return [
      item.name,
      inventoryKindLabel(item.kind),
      item.kind,
      item.type,
      item.level,
      item.weight,
      item.price,
      item.mountType,
      item.effect,
      storageModeLabel(storage.mode),
      storage.targetType,
      storage.note
    ].filter(Boolean).join(' ').toLowerCase();
  }

function compareInventoryDefault(a, b) {
    return compareText(a.item.type, b.item.type)
      || (inventorySortNumber(a.item.level) - inventorySortNumber(b.item.level))
      || (inventorySortNumber(a.item.price) - inventorySortNumber(b.item.price))
      || compareText(a.item.name, b.item.name)
      || compareByIndex(a, b);
  }

function sortInventoryItems(items, sortKey = state.itemSort) {
    const decorated = items.map((item, index) => ({ item, index }));
    decorated.sort((a, b) => {
      switch (sortKey) {
        case 'favorite':
          return compareFavorite('item', a.item, b.item) || compareInventoryDefault(a, b);
        case 'nameAsc':
          return compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'nameDesc':
          return compareText(b.item.name, a.item.name) || compareByIndex(a, b);
        case 'kindTypeName':
          return compareText(inventoryKindLabel(a.item.kind), inventoryKindLabel(b.item.kind))
            || compareText(a.item.type, b.item.type)
            || compareText(a.item.name, b.item.name)
            || compareByIndex(a, b);
        case 'levelAsc':
          return (inventorySortNumber(a.item.level, 'asc') - inventorySortNumber(b.item.level, 'asc')) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'levelDesc':
          return (inventorySortNumber(b.item.level, 'desc') - inventorySortNumber(a.item.level, 'desc')) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'weightAsc':
          return (inventorySortNumber(a.item.weight, 'asc') - inventorySortNumber(b.item.weight, 'asc')) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'weightDesc':
          return (inventorySortNumber(b.item.weight, 'desc') - inventorySortNumber(a.item.weight, 'desc')) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'priceAsc':
          return (inventorySortNumber(a.item.price, 'asc') - inventorySortNumber(b.item.price, 'asc')) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'priceDesc':
          return (inventorySortNumber(b.item.price, 'desc') - inventorySortNumber(a.item.price, 'desc')) || compareText(a.item.name, b.item.name) || compareByIndex(a, b);
        case 'addedNew':
          return compareCreatedAt(b, a);
        case 'addedOld':
          return compareCreatedAt(a, b);
        case 'typeLevelPrice':
        default:
          return compareInventoryDefault(a, b);
      }
    });
    return decorated.map(entry => entry.item);
  }

function filterInventoryItems(items, query, sorted = true) {
    const terms = searchFold(query).split(/\s+/).filter(Boolean);
    const filtered = items
      .filter(item => {
        if (terms.length === 0) return true;
        const haystack = searchFold(inventorySearchText(item));
        return terms.every(term => haystack.includes(term));
      });
    return sorted ? sortInventoryItems(filtered) : filtered;
  }

function matchesInventoryNumericRange(value, min, max) {
    if (!hasFilterValue(min) && !hasFilterValue(max)) return true;
    const numeric = inventoryNumberValue(value);
    if (numeric == null) return false;
    if (hasFilterValue(min) && numeric < toInteger(min)) return false;
    if (hasFilterValue(max) && numeric > toInteger(max)) return false;
    return true;
  }

function hasFilterValue(value) {
    if (Array.isArray(value)) return value.some(entry => normalizeText(entry) !== '');
    return normalizeText(value) !== '';
  }

function normalizeFilterValues(value) {
    if (Array.isArray(value)) return uniqueValues(value);
    const text = normalizeText(value);
    return text ? [text] : [];
  }

function setFilterValues(filterObject, key, values) {
    filterObject[key] = uniqueValues(values);
  }

function clearFilterValues(filterObject, key) {
    filterObject[key] = [];
  }

function removeFilterValue(filterObject, key, value) {
    setFilterValues(filterObject, key, normalizeFilterValues(filterObject[key]).filter(entry => entry !== value));
  }

function matchesAnyFilter(actual, expected) {
    const values = normalizeFilterValues(expected);
    if (values.length === 0) return true;
    const actualText = normalizeText(actual);
    return values.some(value => value === actualText || (isSkillEmptyMarker(value) && isSkillEmptyMarker(actualText)));
  }

function matchesNumericRange(value, min, max) {
    if (!hasFilterValue(min) && !hasFilterValue(max)) return true;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return false;
    if (hasFilterValue(min) && numeric < toInteger(min)) return false;
    if (hasFilterValue(max) && numeric > toInteger(max)) return false;
    return true;
  }

function uniqueValues(values) {
    const seen = new Set();
    const result = [];
    for (const value of values) {
      const text = normalizeText(value);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      result.push(text);
    }
    return result;
  }

function optionDefs(values) {
    return [{ value: '', label: 'すべて' }, ...uniqueValues(values).map(value => ({ value, label: value }))];
  }

function filterDisplayValue(value) {
    return isSkillEmptyMarker(value) ? '指定なし' : normalizeText(value);
  }

function summarizeFilterValues(values, max = 2) {
    const list = normalizeFilterValues(values).map(value => filterDisplayValue(value));
    if (list.length === 0) return '';
    if (list.length <= max) return list.join(', ');
    return `${list.slice(0, max).join(', ')} 他${list.length - max}`;
  }

function rangeFilterText(filterObject, key, labelText) {
    const min = normalizeText(filterObject[`${key}Min`]);
    const max = normalizeText(filterObject[`${key}Max`]);
    if (min && max) return `${labelText}: ${min}〜${max}`;
    if (min) return `${labelText}: ${min}以上`;
    if (max) return `${labelText}: ${max}以下`;
    return '';
  }

function summarizeRangeFilters(filterObject, keys, labels, max = 2) {
    const list = keys
      .map(key => rangeFilterText(filterObject, key, labels[key] || key))
      .filter(Boolean);
    if (list.length === 0) return '';
    if (list.length <= max) return list.join(', ');
    return `${list.slice(0, max).join(', ')} 他${list.length - max}`;
  }

function activeMultiFilterCount(filterObject, keys) {
    return keys.reduce((count, key) => count + normalizeFilterValues(filterObject[key]).length, 0);
  }

function activeRangeFilterCount(filterObject, keys) {
    return keys.reduce((count, key) => (
      count
      + (hasFilterValue(filterObject[`${key}Min`]) ? 1 : 0)
      + (hasFilterValue(filterObject[`${key}Max`]) ? 1 : 0)
    ), 0);
  }

function resetMultiFilters(filterObject, keys) {
    for (const key of keys) {
      filterObject[key] = [];
    }
  }

function resetRangeFilters(filterObject, keys) {
    for (const key of keys) {
      filterObject[`${key}Min`] = '';
      filterObject[`${key}Max`] = '';
    }
  }
