'use strict';


function currentEquipmentDocument() {
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      meta: { ...clone(state.documentMeta.equipment), writerId: state.writerId },
      equipment: clone(state.equipment)
    };
  }

function currentSkillDocument() {
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      meta: { ...clone(state.documentMeta.skill), writerId: state.writerId },
      skills: clone(state.skills)
    };
  }

function currentItemDocument() {
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      meta: { ...clone(state.documentMeta.item), writerId: state.writerId },
      items: clone(state.items),
      presets: clone(state.itemPresets)
    };
  }

function currentDocument(kind = state.activeKind) {
    if (kind === 'skill') return currentSkillDocument();
    if (kind === 'item') return currentItemDocument();
    return currentEquipmentDocument();
  }

async function removeDuplicateRecords(plan) {
    if (!plan.count) return 0;
    const kind = plan.kind;
    assertNoPendingFileSave(kind, '重複データの整理');
    const assertUnchanged = () => {
      if (state.externalUpdates[kind]) {
        throw new Error('他のタブの更新を先に再読込してから、重複を検知してください。');
      }
      if (JSON.stringify(currentDocument(kind)) !== JSON.stringify(plan.sourceDocument)) {
        throw new Error('検知後にDBが変更されました。もう一度、重複を検知してください。');
      }
    };
    assertUnchanged();
    if (!await flushPersistMirror(kind)) {
      throw new Error('現在のDBを保存できませんでした。JSONをダウンロードして退避してください。');
    }
    assertUnchanged();
    await saveBackup(kind, { required: true, purpose: '重複データの整理' });
    assertUnchanged();
    const previousFavorites = normalizeFavorites(state.favorites);
    const recordsKey = kind === 'skill' ? 'skills' : kind === 'item' ? 'items' : 'equipment';
    const retainedIds = new Set(plan.document[recordsKey].map(record => record.id));
    const favorites = {
      ...previousFavorites,
      [kind]: uniqueValues(previousFavorites[kind].map(id => plan.replacements.get(id) || id)).filter(id => retainedIds.has(id))
    };
    try {
      await storageSet(STORAGE_KEYS.favorites, favorites);
    } catch (error) {
      handleBrowserSaveError(error);
      throw new Error('お気に入りを保存できなかったため、重複は削除していません。');
    }
    try {
      assertUnchanged();
      if (!await writeMirrorDocument(kind, plan.document)) {
        throw new Error('DBを保存できなかったため、重複は削除していません。');
      }
    } catch (error) {
      try {
        await storageSet(STORAGE_KEYS.favorites, previousFavorites);
      } catch (saveError) {
        handleBrowserSaveError(saveError);
      }
      throw error;
    }
    const warnings = kind === 'skill' ? state.skillWarnings : kind === 'item' ? state.itemWarnings : state.warnings;
    assignDocument(kind, { document: plan.document, warnings }, sourceLabelForKind(kind), true);
    state.favorites[kind] = favorites[kind];
    const editingKey = kind === 'skill' ? 'skillEditingId' : kind === 'item' ? 'itemEditingId' : 'editingId';
    const draftKey = kind === 'skill' ? 'skillEditDraft' : kind === 'item' ? 'itemEditDraft' : 'editDraft';
    const retainedId = plan.replacements.get(state[editingKey]);
    if (retainedId) {
      state[editingKey] = retainedId;
      if (state[draftKey]) state[draftKey].id = retainedId;
    }
    return plan.count;
  }

function exportItemsForKind(kind) {
    if (kind === 'skill') return filterSkillsForManage(state.skills);
    if (kind === 'item') return filterInventoryForManage(state.items);
    return filterEquipmentForManage(state.equipment);
  }

function exportDocumentForKind(kind = state.activeKind, scope = exportScopeForKind(kind)) {
    if (scope !== 'filtered') return currentDocument(kind);

    if (kind === 'skill') {
      return {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        meta: { writerId: state.writerId },
        skills: clone(exportItemsForKind(kind))
      };
    }

    if (kind === 'item') {
      const items = clone(exportItemsForKind(kind));
      const itemIds = new Set(items.map(item => item.id));
      const itemNames = new Set(items.map(item => normalizeText(item.name)).filter(Boolean));
      const presets = state.itemPresets.map(preset => ({ ...clone(preset),
        itemIds: normalizePresetRefs(preset.itemIds).filter(id => itemIds.has(id)),
        itemNames: normalizePresetRefs(preset.itemNames).filter(name => itemNames.has(name))
      })).filter(preset => preset.itemIds.length || preset.itemNames.length);
      return {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        meta: { writerId: state.writerId },
        items,
        presets
      };
    }

    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      meta: { writerId: state.writerId },
      equipment: clone(exportItemsForKind(kind))
    };
  }

function exportScopeLabel(kind = state.activeKind, scope = exportScopeForKind(kind)) {
    if (scope !== 'filtered') return `DB全体（${(kind === 'skill' ? state.skills.length : kind === 'item' ? state.items.length : state.equipment.length)}件）`;
    return `現在の検索・絞り込み結果（${exportItemsForKind(kind).length}件）`;
  }

function sourceLabelForKind(kind) {
    if (kind === 'skill') return state.skillSourceLabel;
    if (kind === 'item') return state.itemSourceLabel;
    return state.sourceLabel;
  }

function importModeForKind(kind) {
    if (kind === 'skill') return state.skillImportMode;
    if (kind === 'item') return state.itemImportMode;
    return state.importMode;
  }

function setImportModeForKind(kind, value) {
    if (kind === 'skill') {
      state.skillImportMode = value;
    } else if (kind === 'item') {
      state.itemImportMode = value;
    } else {
      state.importMode = value;
    }
  }

function documentCountForKind(kind, normalized) {
    if (kind === 'skill') return normalized.document.skills.length;
    if (kind === 'item') return normalized.document.items.length;
    return normalized.document.equipment.length;
  }

function isActiveDirty() {
    if (state.activeKind === 'skill') return state.skillDirty;
    if (state.activeKind === 'item') return state.itemDirty;
    return state.dirty;
  }

function setDirty(kind, value) {
    if (kind === 'skill') {
      state.skillDirty = value;
    } else if (kind === 'item') {
      state.itemDirty = value;
    } else {
      state.dirty = value;
    }
  }

function exportScopeForKind(kind = state.activeKind) {
    return state.exportScopes[kind] === 'filtered' ? 'filtered' : 'all';
  }

function setExportScopeForKind(kind, scope) {
    state.exportScopes[kind] = scope === 'filtered' ? 'filtered' : 'all';
  }
