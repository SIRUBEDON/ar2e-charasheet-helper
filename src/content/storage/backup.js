'use strict';


function backupStorageKey(kind) {
    return `ytar2e_backup_${kind}_v1`;
  }

function backupCapacityNotice() {
    const quota = typeof chrome !== 'undefined' && chrome.storage?.local?.QUOTA_BYTES || 10 * 1024 * 1024;
    return `保存容量の上限は${quota.toLocaleString()} bytes（通常10MB）です。DBとバックアップで上限に達すると実行できない場合があります。`;
  }

function protectedBackupEntry(backup) {
    if (!backup) return null;
    if (!backup.protectedIsLatest) return backup.protected || null;
    return { meta: backup.meta, document: backup.document, favorites: backup.favorites };
  }

async function loadBackups() {
    for (const kind of ['equipment', 'skill', 'item']) {
      try {
        state.backups[kind] = await storageGet(backupStorageKey(kind));
      } catch (error) {
        handleBrowserSaveError(error);
        state.backups[kind] = null;
      }
    }
  }

async function saveBackup(kind, options = {}) {
    if (options.required) assertNoPendingFileSave(kind, options.purpose || 'DB変更前のバックアップ');
    const originalMemory = currentDocument(kind);
    const backup = {
      meta: { kind, createdAt: nowIso(), schemaVersion: CURRENT_SCHEMA_VERSION, writerId: state.writerId },
      document: clone(options.document || originalMemory),
      favorites: clone(state.favorites[kind]),
      previous: []
    };
    try {
      const prior = await storageGet(backupStorageKey(kind));
      if (prior?.document) {
        const { previous, protected: ignoredProtected, protectedIsLatest: ignoredFlag, ...latest } = prior;
        backup.previous = [latest, ...(Array.isArray(previous) ? previous : [])].slice(0, 2);
        // Older backups have no protection marker; preserve their latest restore point too.
        const protectedBackup = protectedBackupEntry(prior) || latest;
        if (protectedBackup) backup.protected = protectedBackup;
        void ignoredProtected; void ignoredFlag;
      }
      if (options.required) { delete backup.protected; backup.protectedIsLatest = true; }
      try { await storageSet(backupStorageKey(kind), backup); }
      catch (_) {
        backup.previous = [];
        await storageSet(backupStorageKey(kind), backup);
      }
      state.backups[kind] = backup;
      state.backupRestored[kind] = false;
    } catch (error) {
      if (options.required && typeof window.showSaveFilePicker === 'function') {
        const originalStored = await storageGet(STORAGE_KEYS[kind]);
        if (options.document && JSON.stringify(options.document) !== JSON.stringify(originalStored)) throw new Error('バックアップ中にDBが変更されました。もう一度実行してください。');
        const handle = await chooseSaveFile({ suggestedName: `ar2e-backup-${kind}.json`, types: [{ description: 'JSON backup', accept: { 'application/json': ['.json'] } }] }, `${backupCapacityNotice()} ブラウザにバックアップを保存できません。JSONファイルへバックアップを保存し、書き込み完了後に変更を続けます。中止した場合は現在のDBを残します。`, { kind, purpose: options.purpose || 'DB変更前のバックアップ' });
        const value = clone(backup.document);
        const writable = await handle.createWritable();
        // Include changes made while the confirmation, picker or writable was pending.
        backup.favorites = clone(state.favorites[kind]);
        value.meta = { ...value.meta, paletteFavorites: backup.favorites };
        await writable.write(JSON.stringify(value, null, 2));
        await writable.close();
        const storedAfterWrite = await storageGet(STORAGE_KEYS[kind]);
        if (JSON.stringify(currentDocument(kind)) !== JSON.stringify(originalMemory) || JSON.stringify(storedAfterWrite) !== JSON.stringify(originalStored) || JSON.stringify(state.favorites[kind]) !== JSON.stringify(backup.favorites)) throw new Error('バックアップ中にDBまたは★が変更されました。もう一度実行してください。');
        state.backups[kind] = backup;
        state.backupRestored[kind] = false;
        return backup;
      }
      if (options.required) throw new Error('バックアップを保存できなかったため、変更を中止しました。');
      addRuntimeWarning(`backup-${kind}`, `追加前のバックアップを保存できませんでした。既存データを残して追加を続けます: ${formatUserError(error)}`);
    }
    return backup;
  }

function formatBackupTime(backup) {
    const timestamp = backup && backup.meta && backup.meta.createdAt;
    if (!isValidIsoTimestamp(timestamp)) return '';
    try {
      return new Date(timestamp).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
    } catch (_) {
      return timestamp;
    }
  }

async function restoreBackup(kind = state.activeKind) {
    if (state.backupRestored[kind]) return null;
    const latest = state.backups[kind];
    const selected = state.backupSelection[kind] || 0;
    const backup = selected === 'protected' ? protectedBackupEntry(latest) : selected ? latest?.previous?.[selected - 1] : latest;
    if (!backup || !backup.document) return null;
    const restored = await replaceDocumentFromInput(kind, backup.document, '直前のバックアップ', true, { stored: true });
    if (Array.isArray(backup.favorites)) {
      state.favorites[kind] = [...backup.favorites];
      cleanupFavoritesForKind(kind);
      await persistFavorites();
      renderCurrentTab();
    }
    state.backupRestored[kind] = true;
    state.backupSelection[kind] = 0;
    renderCurrentTab();
    return restored;
  }
