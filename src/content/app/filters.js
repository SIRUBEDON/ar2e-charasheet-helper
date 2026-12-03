'use strict';


function filterEquipmentForManage(equipment) {
    const filters = state.equipmentFilters;
    const filtered = filterEquipment(equipment, state.searchQuery, state.searchSlot, false)
      .filter(item => !filters.favoriteOnly || isFavorite('equipment', item.id))
      .filter(item => matchesAnyFilter(item.type, filters.type))
      .filter(item => matchesAnyFilter(item.region, filters.region))
      .filter(item => matchesAnyFilter(item.usage, filters.usage))
      .filter(item => matchesAnyFilter(item.range, filters.range))
      .filter(item => matchesAnyFilter(normalizeBoolean(item.magicItem) ? 'マジックアイテム' : '', filters.magicItem))
      .filter(item => matchesAnyFilter(linkInfo(item).tag, filters.linkTag))
      .filter(item => EQUIPMENT_FILTER_NUMERIC_FIELDS.every(key => matchesNumericRange(item[key], filters[`${key}Min`], filters[`${key}Max`])));
    return sortEquipmentItems(filtered);
  }

function filterSkillsForManage(skills) {
    const filters = state.skillFilters;
    const filtered = filterSkills(skills, state.skillSearchQuery, false)
      .filter(item => !filters.favoriteOnly || isFavorite('skill', item.id))
      .filter(item => matchesAnyFilter(item.timing, filters.timing))
      .filter(item => matchesAnyFilter(item.roll, filters.roll))
      .filter(item => matchesAnyFilter(item.target, filters.target))
      .filter(item => matchesAnyFilter(item.range, filters.range))
      .filter(item => matchesAnyFilter(item.reqd, filters.reqd))
      .filter(item => matchesAnyFilter(item.source, filters.source))
      .filter(item => matchesAnyFilter(item.raceName, filters.raceName))
      .filter(item => matchesAnyFilter(item.category, filters.category))
      .filter(item => matchesNumericRange(skillMaxLevel(item), filters.lvMin, filters.lvMax))
      .filter(item => matchesNumericRange(item.cost, filters.costMin, filters.costMax));
    return sortSkillItems(filtered);
  }

function filterInventoryForManage(items) {
    const filters = state.itemFilters;
    const filtered = filterInventoryItems(items, state.itemSearchQuery, false)
      .filter(item => !filters.favoriteOnly || isFavorite('item', item.id))
      .filter(item => matchesAnyFilter(inventoryKindLabel(item.kind), filters.kind))
      .filter(item => matchesAnyFilter(item.type, filters.type))
      .filter(item => matchesAnyFilter(item.mountType, filters.mountType))
      .filter(item => matchesAnyFilter(storageModeLabel(itemStorageMode(item)), filters.storageMode))
      .filter(item => matchesInventoryNumericRange(item.level, filters.levelMin, filters.levelMax))
      .filter(item => matchesInventoryNumericRange(item.weight, filters.weightMin, filters.weightMax))
      .filter(item => matchesInventoryNumericRange(item.price, filters.priceMin, filters.priceMax))
      .filter(item => matchesNumericRange(itemStorageCapacity(item), filters.storageCapacityMin, filters.storageCapacityMax))
      .filter(item => matchesNumericRange(itemStorageMaxCount(item), filters.storageMaxCountMin, filters.storageMaxCountMax));
    return sortInventoryItems(filtered);
  }

function activeEquipmentFilterCount() {
    return activeMultiFilterCount(state.equipmentFilters, EQUIPMENT_MULTI_FILTER_KEYS)
      + (state.equipmentFilters.favoriteOnly ? 1 : 0)
      + activeRangeFilterCount(state.equipmentFilters, EQUIPMENT_FILTER_NUMERIC_FIELDS);
  }

function activeSkillFilterCount() {
    return activeMultiFilterCount(state.skillFilters, SKILL_MULTI_FILTER_KEYS)
      + (state.skillFilters.favoriteOnly ? 1 : 0)
      + activeRangeFilterCount(state.skillFilters, ['lv', 'cost']);
  }

function activeItemFilterCount() {
    return activeMultiFilterCount(state.itemFilters, ITEM_MULTI_FILTER_KEYS)
      + (state.itemFilters.favoriteOnly ? 1 : 0)
      + activeRangeFilterCount(state.itemFilters, ITEM_FILTER_NUMERIC_FIELDS);
  }

function activeEquipmentConditionCount() {
    return activeEquipmentFilterCount()
      + (hasFilterValue(state.searchQuery) ? 1 : 0)
      + (state.searchSlot !== 'all' ? 1 : 0);
  }

function activeSkillConditionCount() {
    return activeSkillFilterCount()
      + (hasFilterValue(state.skillSearchQuery) ? 1 : 0);
  }

function activeItemConditionCount() {
    return activeItemFilterCount()
      + (hasFilterValue(state.itemSearchQuery) ? 1 : 0);
  }

function resetEquipmentConditions() {
    state.searchQuery = '';
    state.searchSlot = 'all';
    state.equipmentFilters.favoriteOnly = false;
    resetMultiFilters(state.equipmentFilters, EQUIPMENT_MULTI_FILTER_KEYS);
    resetRangeFilters(state.equipmentFilters, EQUIPMENT_FILTER_NUMERIC_FIELDS);
  }

function resetSkillConditions() {
    state.skillSearchQuery = '';
    state.skillFilters.favoriteOnly = false;
    resetMultiFilters(state.skillFilters, SKILL_MULTI_FILTER_KEYS);
    resetRangeFilters(state.skillFilters, ['lv', 'cost']);
  }

function resetItemConditions() {
    state.itemSearchQuery = '';
    state.itemFilters.favoriteOnly = false;
    resetMultiFilters(state.itemFilters, ITEM_MULTI_FILTER_KEYS);
    resetRangeFilters(state.itemFilters, ITEM_FILTER_NUMERIC_FIELDS);
  }
