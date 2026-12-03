'use strict';


function normalizeByKind(kind, input, options = {}) {
    if (kind === 'skill') return normalizeSkillDocument(input, options);
    if (kind === 'item') return normalizeItemDocument(input, options);
    return normalizeDocument(input, options);
  }

function bundledPath(kind) {
    if (kind === 'skill') return 'data/skills.json';
    if (kind === 'item') return 'data/items.json';
    return 'data/equipment.json';
  }

async function loadBundledDocument(kind) {
    const path = bundledPath(kind);
    const response = await fetch(chrome.runtime.getURL(path));
    if (!response.ok) throw new Error(`同梱 ${path} を読み込めませんでした`);
    return normalizeByKind(kind, await response.text());
  }

async function loadInitialDocument(kind) {
    let stored = null;
    try {
      stored = await storageGet(STORAGE_KEYS[kind]);
    } catch (error) {
      handleBrowserSaveError(error);
      throw new Error('保存データを読み込めません。元データを保護するため起動を中止しました。');
    }
    if (stored) {
      state.revisions[kind] = Number(stored.meta?.revision) || 0;
      state.observedRevisions[kind] = state.revisions[kind];
      try {
        const normalized = normalizeByKind(kind, stored, { stored: true });
        if (kind === 'skill') {
          state.skillSourceLabel = 'ブラウザ保存データ';
        } else if (kind === 'item') {
          state.itemSourceLabel = 'ブラウザ保存データ';
        } else {
          state.sourceLabel = 'ブラウザ保存データ';
        }
        return normalized;
      } catch (error) {
        throw new Error(`保存済み${KIND_LABELS[kind]}データを読めません。元データを保護しました: ${formatUserError(error)}`);
      }
    }

    const bundled = await loadBundledDocument(kind);
    if (kind === 'skill') {
      state.skillSourceLabel = '同梱 data/skills.json';
    } else if (kind === 'item') {
      state.itemSourceLabel = '同梱 data/items.json';
    } else {
      state.sourceLabel = '同梱 data/equipment.json';
    }
    try {
      await storageSet(STORAGE_KEYS[kind], withWriterMeta(bundled.document));
    } catch (error) {
      handleBrowserSaveError(error);
    }
    return bundled;
  }


function withWriterMeta(documentValue) {
    const documentCopy = clone(documentValue);
    documentCopy.meta = {
      ...(documentCopy.meta || {}),
      writerId: state.writerId
    };
    return documentCopy;
  }


async function writeMirrorDocument(kind, documentValue, options = {}) {
    state.lastSaveStatus[kind] = false;
    if (state.blockedKinds[kind]) return false;
    if (state.externalUpdates[kind] && !options.force) {
      return false;
    }
    try {
      if (hasChromeStorage() && chrome.runtime?.sendMessage) {
        const result = await chrome.runtime.sendMessage({ type: 'ytar2e:save-document', key: STORAGE_KEYS[kind], document: withWriterMeta(documentValue), expectedRevision: state.revisions[kind], force: Boolean(options.force) });
        if (!result?.saved || state.observedRevisions[kind] > result.revision) {
          state.externalUpdates[kind] = Boolean(result?.conflict || (result?.saved && state.observedRevisions[kind] > result.revision));
          if (result?.error) handleBrowserSaveError(new Error(result.error));
          return false;
        }
        state.revisions[kind] = result.revision;
      } else await storageSet(STORAGE_KEYS[kind], withWriterMeta(documentValue));
      state.externalUpdates[kind] = false;
      clearRuntimeWarning(`external-${kind}`);
      clearRuntimeWarning('browser-save');
      state.lastSaveStatus[kind] = true;
      return true;
    } catch (error) {
      handleBrowserSaveError(error);
      return false;
    }
  }

function persistMirror(kind = state.activeKind) {
    return writeMirrorDocument(kind, currentDocument(kind));
  }

async function flushPersistMirror(kind = state.activeKind, options = {}) {
    return writeMirrorDocument(kind, currentDocument(kind), options);
  }

async function persistOrWarn(kind = state.activeKind) {
    const saved = await persistMirror(kind);
    if (saved) return true;
    if (state.externalUpdates[kind]) {
      showToast('他のタブの更新を検出したため、ブラウザ保存を止めています。再読込か上書き保存を選んでください。');
      return false;
    }
    if (!state.pendingActions?.[kind]) showToast('ブラウザ保存に失敗しました。画面上の変更は残っていますが、JSONを書き出して退避してください。');
    return false;
  }

async function reloadKindFromStorage(kind) {
    try {
      assertNoPendingFileSave(kind, '他タブのDB再読込');
      const stored = await storageGet(STORAGE_KEYS[kind]);
      if (!stored) return;
      const normalized = normalizeByKind(kind, stored, { stored: true });
      await saveBackup(kind, { required: true, purpose: '他タブのDB再読込' });
      assignDocument(kind, normalized, '他のタブのブラウザ保存データ', false);
      state.revisions[kind] = Number(stored.meta?.revision) || 0;
      state.observedRevisions[kind] = state.revisions[kind];
      if (cleanupFavoritesForKind(kind)) await persistFavorites();
      state.externalUpdates[kind] = false;
      clearRuntimeWarning(`external-${kind}`);
      renderCurrentTab();
    } catch (error) {
      showToast(`再読込できませんでした: ${formatUserError(error)}`);
    }
  }

function setupStorageChangeListener() {
    if (!hasChromeStorage() || !chrome.storage.onChanged || state.storageChangeAttached) return;
    state.storageChangeAttached = true;
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      let controlsChanged = false;
      for (const [key, change] of Object.entries(changes)) {
        const favorite = key.match(/^ytar2e_favorite_v2:(equipment|skill|item):(.+)$/);
        if (favorite) {
          setFavorite(favorite[1], decodeURIComponent(favorite[2]), change.newValue === true);
          state.favoriteBaseline[favorite[1]] = [...state.favorites[favorite[1]]];
          controlsChanged = true;
        }
        if (key === characterLevelStorageKey()) {
          state.characterLevelOverride = normalizeText(change.newValue);
          controlsChanged = true;
        }
        for (const kind of ['equipment', 'skill', 'item']) {
          if (key === backupStorageKey(kind)) {
            state.backups[kind] = change.newValue || null;
            if (change.newValue?.meta?.writerId !== state.writerId) { state.backupRestored[kind] = false; state.backupSelection[kind] = 0; }
            controlsChanged = true;
          }
        }
      }
      if (controlsChanged) renderCurrentTab();

      for (const kind of ['equipment', 'skill', 'item']) {
        const change = changes[STORAGE_KEYS[kind]];
        if (!change || !change.newValue) continue;
        state.observedRevisions[kind] = Number(change.newValue.meta?.revision) || 0;
        const writerId = change.newValue.meta && change.newValue.meta.writerId;
        if (writerId && writerId === state.writerId) continue;

        state.externalUpdates[kind] = true;
        const message = `他のタブで${KIND_LABELS[kind]}DBが更新されました`;
        addRuntimeWarning(`external-${kind}`, message, [
          {
            label: '再読込',
            handler: () => reloadKindFromStorage(kind)
          },
          {
            label: 'この内容で上書き',
            handler: async () => {
              await saveBackup(kind, { required: true, purpose: '他タブ更新の上書き', document: await storageGet(STORAGE_KEYS[kind]) });
              const saved = await flushPersistMirror(kind, { force: true });
              if (saved) {
                showToast(`${KIND_LABELS[kind]}DBを現在の内容で上書き保存しました`);
              } else {
                showToast('上書き保存に失敗しました');
              }
            }
          }
        ]);
      }
    });
  }

function assignDocument(kind, normalized, label, dirty) {
    state.fileHandles[kind] = null;
    state.fileHandleNames[kind] = '';
    state.documentMeta[kind] = clone(normalized.document.meta || {});

    if (kind === 'skill') {
      state.skills = normalized.document.skills;
      state.skillWarnings = normalized.warnings;
      state.skillSourceLabel = label;
    } else if (kind === 'item') {
      state.items = normalized.document.items;
      state.itemPresets = normalized.document.presets || [];
      state.itemWarnings = normalized.warnings;
      state.itemSourceLabel = label;
    } else {
      state.equipment = normalized.document.equipment;
      state.warnings = normalized.warnings;
      state.sourceLabel = label;
    }
    setDirty(kind, Boolean(dirty));
  }
