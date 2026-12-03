'use strict';


async function init() {
    if (state.initialized || !isEditableSheet()) return;
    state.initialized = true;
    state.writerId = generateId();
    setupStorageChangeListener();
    await clearLegacyFileHandles();
    try {
      const width = Number(await storageGet(PANEL_WIDTH_STORAGE_KEY));
      state.panelWidth = width > 0 ? clampPanelWidth(width) : 0;
    } catch (_) { state.panelWidth = 0; }

    for (const kind of ['equipment', 'skill', 'item']) {
      try {
        const loaded = await loadInitialDocument(kind);
        assignDocument(kind, loaded, sourceLabelForKind(kind), false);
      } catch (error) {
        state.blockedKinds[kind] = true;
        addRuntimeWarning(`load-${kind}`, `${KIND_LABELS[kind]}の保存データを保護しました。${error.message}`, [
          { label: '元データを書き出す', handler: () => downloadRawStoredDocument(kind) },
          { label: '元データを退避して同梱データで使い始める', handler: () => recoverProtectedDocument(kind).catch(() => {}) },
          { label: '元データを退避してJSONを取り込む', handler: () => importJsonByInput('replace', { kind, multiple: false, recovery: true }) },
          { label: 'ページを再読込', handler: () => window.location.reload() }
        ]);
      }
    }

    await loadFavorites();
    if (cleanupFavorites()) {
      await persistFavorites();
    }
    try {
      const levelKey = characterLevelStorageKey();
      const savedCharacterLevel = await storageGet(levelKey) ?? await storageGet(STORAGE_KEYS.characterLevelOverride);
      state.characterLevelOverride = normalizeText(savedCharacterLevel);
    } catch (error) {
      handleBrowserSaveError(error);
      state.characterLevelOverride = '';
    }
    await loadBackups();
    await loadPanelCollapsed();
    await loadViewModes();

    for (const kind of ['equipment', 'skill', 'item']) {
      const savedHandle = await loadFileHandle(kind);
      if (savedHandle) {
        state.fileHandles[kind] = savedHandle;
        state.fileHandleNames[kind] = savedHandle.name || '';
      }
    }

    renderPanel();
    attachSuggestionInputs();
    attachSlotResetButtons();
    attachSheetDatalists();
    const refreshLinks = debounce(() => { if (!state.panelCollapsed && state.activeKind === 'equipment') renderCurrentTab(); }, SEARCH_RENDER_DELAY);
    document.addEventListener('input', event => { if (!event.target.closest?.('#ytar2e-panel') && /^(armament|I[RHLBSA]_|level$|SL_level$)/.test(event.target.name || '')) refreshLinks(); });
  }

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      init().catch(error => { addRuntimeWarning('startup', formatUserError(error)); if (document.body) { renderPanel(); renderCurrentTab(); } });
    });
  } else {
    init().catch(error => { addRuntimeWarning('startup', formatUserError(error)); if (document.body) { renderPanel(); renderCurrentTab(); } });
  }
