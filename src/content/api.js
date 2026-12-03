'use strict';


const publicApi = {
    constants: {
      SLOT_DEFS,
      SLOT_ORDER,
      NUMERIC_FIELDS,
      RANGES,
      WEAPON_TYPES,
      WEAPON_USAGES,
      ARMOUR_USAGES,
      EQUIPMENT_REGIONS,
      EQUIPMENT_LEVEL_FIELD,
      EQUIPMENT_SORT_OPTIONS,
      SKILL_SORT_OPTIONS,
      TYPE_OPTIONS,
      USAGE_OPTIONS,
      SEARCH_TARGETS,
      SKILL_TIMINGS,
      SKILL_ROLLS,
      SKILL_TARGETS,
      SKILL_RANGES,
      SKILL_REQDS,
      SKILL_CATEGORIES,
      SKILL_RACES,
      SKILL_SOURCE_LABELS,
      SKILL_CLASS_SOURCES,
      INVENTORY_KIND_OPTIONS,
      INVENTORY_ITEM_TYPE_OPTIONS,
      INVENTORY_MOUNT_TYPE_OPTIONS,
      INVENTORY_TYPE_OPTIONS,
      MOUNT_TYPE_OPTIONS,
      ITEM_MARKER_OPTIONS,
      ITEM_PRICE_OPTIONS,
      STORAGE_MODE_OPTIONS,
      ITEM_SORT_OPTIONS,
      TOTAL_NOTE_FIELD_CANDIDATES
    },
    normalizeDocument(input) {
      return normalizeDocument(input).document;
    },
    normalizeDocumentWithWarnings: normalizeDocument,
    normalizeSkillDocument(input) {
      return normalizeSkillDocument(input).document;
    },
    normalizeSkillDocumentWithWarnings: normalizeSkillDocument,
    normalizeItemDocument(input) {
      return normalizeItemDocument(input).document;
    },
    normalizeItemDocumentWithWarnings: normalizeItemDocument,
    filterEquipment,
    filterSkills,
    filterInventoryItems,
    sortEquipmentItems,
    sortSkillItems,
    sortInventoryItems,
    applyEquipmentToSlot,
    applyEquipmentToSlotWithWarning,
    detectCharacterLevel,
    getCurrentCharacterLevel,
    applySkillToRow,
    applySkillToEmptyRow,
    applyInventoryItemToSheet,
    applyInventoryItemsToSheet,
    appendInventoryItemPurchaseToCashbook,
    appendLinkSummaryToSheet,
    readOwnedItemsFromSheet,
    writeOwnedItemsToSheet,
    parseYutorizeInventoryLine,
    serializeYutorizeInventoryRows,
    clearSlot,
    appendCashbookEntry,
    appendEquipmentPurchaseToCashbook,
    appendEquipmentPurchaseToCashbookWithUndo,
    appendEquippedEquipmentPurchasesToCashbook,
    appendEquippedEquipmentPurchasesToCashbookWithUndo,
    readEquippedEquipmentFromSheet,
    matchEquippedEquipmentFromSheet,
    openPanel() {
      setPanelOpen(true);
    },
    closePanel() {
      setPanelOpen(false);
    },
    async reloadData() {
      const loaded = await loadInitialDocument('equipment');
      assignDocument('equipment', loaded, state.sourceLabel, false);
      const loadedSkills = await loadInitialDocument('skill');
      assignDocument('skill', loadedSkills, state.skillSourceLabel, false);
      const loadedItems = await loadInitialDocument('item');
      assignDocument('item', loadedItems, state.itemSourceLabel, false);
      renderCurrentTab();
    },
    async restoreBundledData(kind = state.activeKind) {
      return restoreBundledDocument(kind);
    }
  };

window.YTAR2EEquipmentHelper = publicApi;
