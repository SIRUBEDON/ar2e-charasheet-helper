'use strict';

const FILE_SAVE_SELECTION_ERRORS = new WeakSet();
const FILE_SAVE_REQUESTS = new Map();

function assertNoPendingFileSave(kind, purpose) {
    const pending = FILE_SAVE_REQUESTS.get(JSON.stringify([kind, purpose]));
    if (!pending) return;
    (pending.save.disabled ? pending.section : pending.save).focus();
    pending.section.scrollIntoView({ block: 'nearest' });
    throw new Error(`${KIND_LABELS[kind]}DBの「${purpose}」は保存先の選択を待っています。表示中の保存確認で続けるか、中止してください。`);
  }

// The execute click supplies a fresh user activation, regardless of how long the
// preceding storage work or reading the explanation took.
function chooseSaveFile(options, explanation, { kind, purpose, fallbackLabel = 'JSONを書き出す' }) {
    if (typeof window.showSaveFilePicker !== 'function') return Promise.reject(new Error(`この環境では保存先を選べません。「${fallbackLabel}」で退避してください。`));
    const key = JSON.stringify([kind, purpose]);
    try { assertNoPendingFileSave(kind, purpose); }
    catch (error) { return Promise.reject(error); }
    return new Promise((resolve, reject) => {
      const section = createElement('section', 'ytar2e-status ytar2e-file-save ytar2e-section');
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', '保存先の選択');
      section.tabIndex = -1;
      section.appendChild(createElement('p', '', `${KIND_LABELS[kind]}DB（${purpose}）: ${explanation}`));
      const save = createElement('button', 'ytar2e-button', 'ファイルへ保存して続ける');
      const cancel = createElement('button', 'ytar2e-button', '中止');
      save.type = cancel.type = 'button';
      const finish = (error, handle) => {
        FILE_SAVE_REQUESTS.delete(key);
        section.remove();
        if (error) {
          if (typeof error === 'object') FILE_SAVE_SELECTION_ERRORS.add(error);
          reject(error);
        } else resolve(handle);
      };
      save.addEventListener('click', () => {
        if (save.disabled) return;
        let selection;
        try { selection = window.showSaveFilePicker(options); }
        catch (error) { finish(error); return; }
        save.disabled = cancel.disabled = true;
        Promise.resolve(selection).then(handle => finish(null, handle), error => finish(error));
      });
      cancel.addEventListener('click', () => finish(Object.assign(new Error('操作をキャンセルしました。'), { name: 'AbortError' })));
      section.append(save, cancel);
      FILE_SAVE_REQUESTS.set(key, { section, save });
      // Keep the request outside the tab content, which storage warnings may rerender.
      (document.getElementById('ytar2e-panel') || document.body).appendChild(section);
      save.focus();
      section.scrollIntoView({ block: 'nearest' });
    });
  }


function renderDuplicateCleanupSection(kind) {
    const section = createElement('details', 'ytar2e-data-duplicates');
    section.appendChild(createElement('summary', '', '重複データの整理'));
    section.appendChild(createElement('p', 'ytar2e-card-meta', 'DB全体を対象に、ID・作成日時・更新日時以外の内容が同じデータを検知します。同名でも内容が違うデータは残します。'));
    const checkButton = createElement('button', 'ytar2e-button', '重複を検知');
    checkButton.type = 'button';
    section.appendChild(checkButton);
    const result = createElement('div', 'ytar2e-section');
    result.setAttribute('aria-live', 'polite');
    section.appendChild(result);
    checkButton.addEventListener('click', () => {
      clearElement(result);
      const plan = createDuplicateRemovalPlan(kind);
      result.appendChild(createElement('p', 'ytar2e-card-meta', plan.count
        ? `内容が同じ重複が${plan.count}件（${plan.groups.length}組）あります。各組の先頭1件を残し、削除前のバックアップを保存します。${backupCapacityNotice()}`
        : '内容が同じ重複はありません。'));
      if (plan.similarGroups.length) {
        result.appendChild(createElement('p', '', '似ているデータ（削除しません）'));
        const similar = createElement('ul');
        for (const names of plan.similarGroups) similar.appendChild(createElement('li', '', names));
        result.appendChild(similar);
      }
      if (!plan.count) return;
      const preview = createElement('ul', 'ytar2e-card-meta');
      for (const group of plan.groups.slice(0, 10)) {
        preview.appendChild(createElement('li', '', `${group.label}: ${group.name || '(名称未設定)'} — 重複${group.count}件`));
      }
      if (plan.groups.length > 10) preview.appendChild(createElement('li', '', `ほか${plan.groups.length - 10}組`));
      result.appendChild(preview);
      const deleteButton = createElement('button', 'ytar2e-button ytar2e-button-danger', `重複${plan.count}件を削除`);
      deleteButton.type = 'button';
      deleteButton.addEventListener('click', async () => {
        deleteButton.disabled = true;
        checkButton.disabled = true;
        deleteButton.textContent = '削除中…';
        try {
          const count = await removeDuplicateRecords(plan);
          renderCurrentTab();
          showToast(`重複${count}件を削除しました。データ管理のバックアップから元に戻せます。`);
        } catch (error) {
          const message = formatUserError(error);
          showToast(message);
          result.appendChild(createElement('p', 'ytar2e-card-meta', message));
          checkButton.disabled = false;
          deleteButton.textContent = 'もう一度検知してください';
        }
      });
      result.appendChild(deleteButton);
    });
    return section;
  }

function createDataGroup(title, key) {
    const section = createElement('section', 'ytar2e-data-group');
    section.dataset.dataGroup = key;
    const heading = createElement('h3', 'ytar2e-data-group-title', title);
    heading.id = `ytar2e-data-${key}-heading`;
    section.setAttribute('aria-labelledby', heading.id);
    section.appendChild(heading);
    return section;
  }

function renderDataImportArea() {
    const area = createElement('div');
    const dropzone = createElement('div', 'ytar2e-import-dropzone');
    dropzone.setAttribute('aria-busy', String(state.dataImportBusy));
    dropzone.appendChild(createElement('div', 'ytar2e-import-title', state.dataImportBusy ? 'データを取り込み中…' : 'JSONをここへドロップ'));
    dropzone.appendChild(createElement('p', 'ytar2e-data-help', '装備・スキル・アイテムを自動判別。複数ファイルもまとめて取り込めます。'));
    const button = createElement('button', 'ytar2e-button ytar2e-button-primary', 'ファイルを選んで取り込む');
    button.type = 'button';
    button.disabled = state.dataImportBusy;
    button.addEventListener('click', () => importJsonByInput());
    dropzone.appendChild(button);
    area.appendChild(dropzone);
    const results = createElement('div', 'ytar2e-import-results');
    results.setAttribute('aria-live', 'polite');
    for (const report of state.dataImportResults) {
      const row = createElement('div', `ytar2e-import-result${report.error ? ' ytar2e-import-error' : ''}`);
      row.appendChild(createElement('strong', '', `${report.label}${report.kind ? ` → ${KIND_LABELS[report.kind]}` : ''}`));
      const counts = [`${report.count || 0}件取り込み`];
      if (report.presetCount) counts.push(`プリセット${report.presetCount}件`);
      const skipped = (report.skippedCount || 0) + (report.skippedPresetCount || 0);
      if (skipped) counts.push(`同じ内容${skipped}件をスキップ`);
      row.appendChild(createElement('div', '', report.error || counts.join(' / ')));
      if (report.warnings && report.warnings.length) {
        const warnings = createElement('details', 'ytar2e-import-warnings');
        warnings.appendChild(createElement('summary', '', `読込時の注意（${report.warnings.length}件）`));
        for (const warning of report.warnings) warnings.appendChild(createElement('div', '', warning));
        row.appendChild(warnings);
      }
      results.appendChild(row);
    }
    const dismiss = createElement('button', 'ytar2e-button', '取り込み結果を閉じる');
    dismiss.type = 'button';
    dismiss.addEventListener('click', () => { state.dataImportResults = []; renderCurrentTab(); });
    results.appendChild(dismiss);
    area.appendChild(results);
    return area;
  }

function detectImportKinds(input) {
    if (input && typeof input === 'object' && !Array.isArray(input)) {
      const kinds = ['equipment', 'skill', 'item'].filter(kind => Array.isArray(input[importRecordsKey(kind)]));
      if (kinds.length) return kinds;
    }
    if (Array.isArray(input) && input.length) {
      const keys = {
        equipment: ['slots', 'equipLevel', 'atk', 'acc', 'usage', 'link', 'magicItem'],
        skill: ['timing', 'slMax', 'source', 'reqd', 'raceName', 'roll', 'target'],
        item: ['kind', 'itemKind', 'storage', 'mountType', 'size']
      };
      const kinds = Object.keys(keys).filter(kind => input.some(record => record && keys[kind].some(key => Object.hasOwn(record, key))));
      if (kinds.length === 1) return kinds;
    }
    throw new Error('データの種類を判別できません。equipment・skills・itemsのいずれかを含むJSONを選んでください。');
  }

async function importDataFiles(files, options = {}) {
    if (!files.length) return [];
    if (state.dataImportBusy) {
      showToast('前の取り込みが終わってから、ファイルを追加してください。');
      return [];
    }
    const mode = options.mode === 'replace' ? 'replace' : 'append';
    const skipDuplicates = !options.recovery && options.skipDuplicates !== false;
    state.dataImportBusy = true;
    state.dataImportResults = [];
    state.activeTab = 'json';
    renderCurrentTab();
    try {
      const loaded = [];
      for (const file of files) loaded.push(await (async () => {
        try {
          if (!/\.json$/i.test(file.name)) throw new Error('JSONファイルを選んでください。');
          if (file.size > 10 * 1024 * 1024 && !confirmLargeImport('ファイルが10MBを超えています。')) throw new Error('取り込みを中止しました。');
          let text;
          try { text = file.arrayBuffer ? new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) : await file.text(); }
          catch (_) { throw new Error('UTF-8のJSONを選んでください。文字コードを変換してから取り込んでください。'); }
          let input;
          try { input = JSON.parse(text.replace(/^\uFEFF/, '')); }
          catch (_) { throw new Error('JSONの形式が正しくありません。ファイルの内容を確認してください。'); }
          const ignored = options.kind ? selectedImportKinds(input, options.kind) : [];
          const kinds = options.kind ? [options.kind] : (() => { try { return detectImportKinds(input); } catch (error) { if (!Array.isArray(input)) throw error; return [state.activeKind]; } })();
          const entries = [];
          for (const kind of kinds) {
            try {
              const normalized = await prepareImportInput(kind, input);
              if (ignored.length) normalized.warnings.push(`読まなかった種類: ${ignored.map(value => KIND_LABELS[value]).join('、')}`);
              entries.push({ kind, label: file.name, ...normalized });
            } catch (error) { entries.push({ kind, label: file.name, error: formatUserError(error) }); }
          }
          return entries;
        } catch (error) {
          return [{ label: file.name, error: formatUserError(error) }];
        }
      })());
      const groups = new Map();
      const reports = [];
      for (const entry of loaded.flat()) {
        if (entry.error) { reports.push(entry); continue; }
        if (!groups.has(entry.kind)) groups.set(entry.kind, []);
        groups.get(entry.kind).push(entry);
      }
      let firstKind = '';
      for (const [kind, sources] of groups) {
        try {
          const kindMode = (options.kind || kind === state.activeKind) ? mode : importModeForKind(kind);
          if (kindMode === 'replace' && kind !== state.activeKind && !window.confirm(`${KIND_LABELS[kind]}の全データを置き換えますか？ ${backupCapacityNotice()}`)) throw new Error('置換を取り消しました');
          const base = kindMode === 'replace'
            ? { schemaVersion: CURRENT_SCHEMA_VERSION, [importRecordsKey(kind)]: [], ...(kind === 'item' ? { presets: [] } : {}) }
            : currentDocument(kind);
          const merged = mergeImportDocuments(kind, sources, base, skipDuplicates);
          const warnings = sources.flatMap(source => source.warnings);
          if (options.recovery && state.blockedKinds[kind]) await recoverProtectedDocument(kind, { document: merged.document, warnings });
          else await applyMergedImport(kind, merged, sources.map(source => source.label).join('、'), kindMode, warnings);
          reports.push(...merged.reports.map((report, index) => ({ ...report, warnings: sources[index].warnings })));
          if (!firstKind) firstKind = kind;
        } catch (error) {
          reports.push(...sources.map(source => ({ kind, label: source.label, error: formatUserError(error) })));
        }
      }
      state.dataImportResults = reports;
      if (firstKind) state.activeKind = firstKind;
      showToast(reports.some(report => report.error) ? '取り込めなかったファイルがあります。データ管理で結果を確認してください。' : 'データを取り込みました。');
      return reports;
    } finally {
      state.dataImportBusy = false;
      renderCurrentTab();
    }
  }

function attachDataFileDrop(panel) {
    const hasFiles = event => event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files');
    panel.addEventListener('dragover', event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      panel.classList.add('ytar2e-file-dragging');
    });
    panel.addEventListener('dragleave', event => {
      if (!panel.contains(event.relatedTarget)) panel.classList.remove('ytar2e-file-dragging');
    });
    panel.addEventListener('drop', event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      panel.classList.remove('ytar2e-file-dragging');
      importDataFiles(Array.from(event.dataTransfer.files), {
        mode: importModeForKind(state.activeKind), skipDuplicates: state.skipDuplicateImports
      }).catch(error => showToast(`取り込めませんでした: ${formatUserError(error)}`));
    });
  }

function renderJsonTab() {
    const container = state.els.content;
    clearElement(container);
    renderRuntimeWarnings(container);
    const kind = state.activeKind;
    const sourceLabel = sourceLabelForKind(kind);
    const fileHandleName = state.fileHandleNames[kind];
    const importMode = importModeForKind(kind);

    const status = createElement('div', 'ytar2e-status ytar2e-section');
    status.textContent = [
      `対象: ${KIND_LABELS[kind]}`,
      `読込元: ${sourceLabel}`,
      fileHandleName ? `連携ファイル: ${fileHandleName}` : '連携ファイル: 未選択',
      fileHandleName ? (isActiveDirty() ? 'ファイル: 未反映の変更があります' : 'ファイル: 読込・保存時点と一致') : 'ファイル: 未連携（ブラウザ内に保存）'
    ].join('\n');
    status.style.whiteSpace = 'pre-wrap';
    container.appendChild(status);

    const management = createDataGroup('データ管理', 'management');
    const imports = createDataGroup('データの取り込み', 'imports');
    const backups = createDataGroup('バックアップ', 'backups');
    container.appendChild(management);
    container.appendChild(imports);
    container.appendChild(backups);

    const modeWrap = createElement('label', 'ytar2e-control ytar2e-section');
    modeWrap.appendChild(createElement('span', 'ytar2e-label', '取り込み方式'));
    const modeSelect = createElement('select', 'ytar2e-select');
    modeSelect.setAttribute('aria-label', '取り込み方式');
    modeSelect.disabled = state.dataImportBusy;
    const modes = [
      ['append', '追加（既存DBを残す）'],
      ['replace', '上書き（DB全体を置換）']
    ];
    for (const [value, label] of modes) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = value === importMode;
      modeSelect.appendChild(option);
    }
    modeSelect.addEventListener('change', () => {
      setImportModeForKind(state.activeKind, modeSelect.value);
    });
    modeWrap.appendChild(modeSelect);
    imports.appendChild(modeWrap);
    const skipLabel = createElement('label', 'ytar2e-import-option');
    const skipInput = createElement('input');
    skipInput.type = 'checkbox';
    skipInput.checked = state.skipDuplicateImports;
    skipInput.disabled = state.dataImportBusy;
    skipInput.addEventListener('change', () => { state.skipDuplicateImports = skipInput.checked; });
    skipLabel.appendChild(skipInput);
    skipLabel.appendChild(createElement('span', '', '同じ内容のデータをスキップ'));
    imports.appendChild(skipLabel);
    imports.appendChild(renderDataImportArea());

    const exportWrap = createElement('div', 'ytar2e-section');
    exportWrap.appendChild(createElement('span', 'ytar2e-label', '書き出す範囲'));
    const exportScopeSelect = createElement('select', 'ytar2e-select');
    exportScopeSelect.setAttribute('aria-label', '書き出す範囲');
    const exportScopes = [
      ['all', exportScopeLabel(kind, 'all')],
      ['filtered', exportScopeLabel(kind, 'filtered')]
    ];
    for (const [value, label] of exportScopes) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = value === exportScopeForKind(kind);
      exportScopeSelect.appendChild(option);
    }
    exportScopeSelect.addEventListener('change', () => {
      setExportScopeForKind(kind, exportScopeSelect.value);
      renderCurrentTab();
    });
    exportWrap.appendChild(exportScopeSelect);
    const editConditionsButton = createElement('button', 'ytar2e-button ytar2e-button-small', '検索・条件を編集');
    editConditionsButton.type = 'button';
    editConditionsButton.addEventListener('click', () => {
      state.activeTab = 'manage';
      renderCurrentTab();
    });
    exportWrap.appendChild(editConditionsButton);
    management.appendChild(exportWrap);

    const actions = createElement('div', 'ytar2e-actions ytar2e-section');
    const openButton = createElement('button', 'ytar2e-button', 'ファイルを開いて連携');
    openButton.type = 'button';
    openButton.disabled = state.dataImportBusy;
    openButton.addEventListener('click', openJsonFile);
    actions.appendChild(openButton);

    const saveButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '連携ファイルに保存');
    saveButton.type = 'button';
    saveButton.disabled = state.dataImportBusy;
    saveButton.addEventListener('click', saveJsonFile);
    actions.appendChild(saveButton);

    const backupActions = createElement('div', 'ytar2e-actions');
    const restoreButton = createElement('button', 'ytar2e-button', '同梱データに戻す');
    restoreButton.type = 'button';
    restoreButton.disabled = state.dataImportBusy;
    restoreButton.title = `現在の${KIND_LABELS[kind]}DBを同梱JSONで置き換えます`;
    restoreButton.addEventListener('click', async () => {
      if (!confirm(`現在の${KIND_LABELS[kind]}DBを同梱JSONで置き換えます。ブラウザ保存データを同梱JSONで置き換え、連携ファイル指定も解除します。よろしいですか？ ${backupCapacityNotice()}`)) return;
      try {
        const restored = await restoreBundledDocument(kind);
        const count = documentCountForKind(kind, restored);
        showToast(`${KIND_LABELS[kind]}を同梱JSONの${count}件に戻しました`);
      } catch (error) {
        showToast(`同梱JSONへ戻せませんでした: ${formatUserError(error)}`);
      }
    });

    const recoveryButton = createElement('button', 'ytar2e-button', '退避JSONを復旧');
    recoveryButton.type = 'button';
    recoveryButton.addEventListener('click', () => importJsonByInput('replace', { kind, multiple: false, recovery: true }));
    backupActions.appendChild(recoveryButton);
    const archiveButton = createElement('button', 'ytar2e-button', '退避した元データを書き出す');
    archiveButton.type = 'button';
    archiveButton.addEventListener('click', () => downloadRecoveryArchives(kind));
    backupActions.appendChild(archiveButton);
    backups.appendChild(createElement('p', 'ytar2e-data-help', backupCapacityNotice()));
    const backup = state.backups[kind];
    const backupLabel = formatBackupTime(backup);
    const backupButton = createElement('button', 'ytar2e-button', '直前の状態に戻す');
    backupButton.type = 'button';
    backupButton.disabled = state.dataImportBusy || !backup || !backup.document || state.backupRestored[kind];
    backupButton.addEventListener('click', async () => {
      try {
        const restored = await restoreBackup(kind);
        if (restored) {
          const count = documentCountForKind(kind, restored);
          showToast(`${KIND_LABELS[kind]}をバックアップの${count}件へ戻しました`);
        }
      } catch (error) {
        showToast(`バックアップへ戻せませんでした: ${formatUserError(error)}`);
      }
    });
    if (backup?.previous?.length || protectedBackupEntry(backup)) {
      const select = createSelectFromOptions([backup, ...(backup.previous || [])].map((entry, index) => ({ value: String(index), label: `${index + 1}世代前: ${formatBackupTime(entry)}` })).concat(protectedBackupEntry(backup) ? [{ value: 'protected', label: `長期保持の保護枠: ${formatBackupTime(protectedBackupEntry(backup))}` }] : []), String(state.backupSelection[kind] || 0), 'backup-generation');
      select.setAttribute('aria-label', '復元するバックアップ');
      select.addEventListener('change', () => { state.backupSelection[kind] = select.value === 'protected' ? 'protected' : Number(select.value); state.backupRestored[kind] = false; renderCurrentTab(); });
      backupActions.appendChild(select);
    }
    const clearBackupButton = createElement('button', 'ytar2e-button', 'バックアップ履歴を削除');
    clearBackupButton.type = 'button';
    clearBackupButton.disabled = !backup;
    clearBackupButton.addEventListener('click', async () => {
      if (!window.confirm('この種類のバックアップ履歴を削除して容量を空けますか？現在のDBは残ります。')) return;
      try { await storageRemove(backupStorageKey(kind)); state.backups[kind] = null; renderCurrentTab(); }
      catch (error) { showToast(`履歴を削除できません: ${formatUserError(error)}`); }
    });
    backupActions.appendChild(clearBackupButton);
    const usage = createElement('p', 'ytar2e-data-help', '保存容量を確認中');
    backups.appendChild(usage);
    const refreshUsage = () => storageUsage().then(value => { usage.textContent = `使用量: ${value}`; }, () => { usage.textContent = '保存容量を取得できませんでした'; });
    refreshUsage();
    backupActions.appendChild(backupButton);
    backupActions.appendChild(restoreButton);
    backups.appendChild(createElement('p', 'ytar2e-data-help', backupLabel ? `直前のバックアップ: ${backupLabel}` : 'バックアップはまだありません。置き換えや重複削除の前に自動作成します。'));
    backups.appendChild(backupActions);
    backups.appendChild(renderRecoveryArchives(kind, refreshUsage));

    const exportButton = createElement('button', 'ytar2e-button', 'JSONを書き出す');
    exportButton.type = 'button';
    exportButton.disabled = state.dataImportBusy;
    exportButton.addEventListener('click', () => downloadJson({ scope: exportScopeForKind(kind) }));
    const exportActions = createElement('div', 'ytar2e-actions');
    exportActions.appendChild(exportButton);
    exportActions.appendChild(editConditionsButton);
    exportWrap.appendChild(exportActions);
    management.insertBefore(actions, exportWrap);
    management.insertBefore(createElement('p', 'ytar2e-data-help', '「開いて連携」は選択中のDBをファイルの内容で置き換えます。連携先がない場合、保存先を選んで書き込み、そのファイルへ連携します（DBは置き換えません）。'), exportWrap);
    management.appendChild(renderDuplicateCleanupSection(kind));

    const warnings = activeWarnings();
    if (warnings.length > 0) {
      const warning = createElement('div', 'ytar2e-status');
      warning.textContent = `読込時の注意:\n${warnings.join('\n')}`;
      warning.style.whiteSpace = 'pre-wrap';
      container.appendChild(warning);
    }

    if (!('showOpenFilePicker' in window)) {
      const fallback = createElement('div', 'ytar2e-status');
      fallback.textContent = 'この環境ではファイル選択APIを使えません。「JSONを書き出す」で保存してください。';
      container.appendChild(fallback);
    }
  }

async function openJsonFile() {
    const kind = state.activeKind;
    try {
      if (!('showOpenFilePicker' in window)) {
        await importJsonByInput('replace', { kind, multiple: false, skipDuplicates: false });
        return;
      }
      const handles = await window.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: `${KIND_LABELS[kind]} JSON`,
            accept: {
              'application/json': ['.json']
            }
          }
        ]
      });
      if (!handles || handles.length === 0) return;
      const handle = handles[0];
      const file = await handle.getFile();
      if (file.size > 10 * 1024 * 1024 && !confirmLargeImport('ファイルが10MBを超えています。')) throw new Error('取り込みを中止しました。');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      await replaceDocumentFromInput(kind, text, file.name, false);
      state.fileHandles[kind] = handle;
      state.fileHandleNames[kind] = file.name;
      await saveFileHandle(kind, handle);
      showToast('JSONを読み込みました');
      renderCurrentTab();
    } catch (error) {
      if (error && error.name === 'AbortError' && !FILE_SAVE_SELECTION_ERRORS.has(error)) return;
      showToast(`JSONを開けませんでした: ${formatUserError(error)}`);
    }
  }

async function saveJsonFile() {
    const kind = state.activeKind;
    try {
      let handle = state.fileHandles[kind];
      if (!handle) {
        if (typeof window.showSaveFilePicker !== 'function') throw new Error('この環境では保存先を選べません。「JSONを書き出す」で退避してください。');
        handle = await window.showSaveFilePicker({ suggestedName: `ar2e-${kind}.json`, types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] });
      } else if (!await verifyFilePermission(handle, 'readwrite')) {
        handle = await chooseSaveFile({ suggestedName: `ar2e-${kind}.json`, types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] }, '連携ファイルへの書き込みが許可されませんでした。別の保存先を選んで保存し、そのファイルへ連携します。', { kind, purpose: '連携ファイルへの保存' });
      }
      if (!await flushPersistMirror(kind)) throw new Error('ブラウザ保存に失敗したため、ファイルへの保存を中止しました。');
      const value = currentDocument(kind);
      delete value.meta.writerId; delete value.meta.revision;
      value.meta.paletteFavorites = clone(state.favorites[kind]);
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(value, null, 2));
      await writable.close();
      state.fileHandles[kind] = handle;
      state.fileHandleNames[kind] = handle.name || '';
      setDirty(kind, false);
      showToast('JSONへ保存しました');
      renderCurrentTab();
    } catch (error) {
      if (error?.name !== 'AbortError' || FILE_SAVE_SELECTION_ERRORS.has(error)) showToast(`JSONへ保存できませんでした: ${formatUserError(error)}`);
    }
  }

function importJsonByInput(mode = importModeForKind(state.activeKind), options = {}) {
    const skipDuplicates = options.skipDuplicates ?? state.skipDuplicateImports;
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.multiple = options.multiple !== false;
      input.addEventListener('cancel', () => resolve());
      input.addEventListener('change', async () => {
        const files = Array.from(input.files || []);
        if (!files.length) {
          resolve();
          return;
        }
        try {
          await importDataFiles(files, { mode, skipDuplicates, kind: options.kind, recovery: options.recovery });
        } catch (error) {
          showToast(`インポートできませんでした: ${formatUserError(error)}`);
        }
        resolve();
      });
      input.click();
    });
  }

function formatDateForFilename(date = new Date()) {
    const pad = value => String(value).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  }

async function downloadJson(options = {}) {
    const kind = state.activeKind;
    const scope = options.scope === 'filtered' ? 'filtered' : 'all';
    await flushPersistMirror(kind);
    const documentValue = exportDocumentForKind(kind, scope);
    if (scope === 'filtered' && !documentValue[importRecordsKey(kind)]?.length) { showToast('書き出すデータがありません。検索条件を確認してください。'); return; }
    delete documentValue.meta?.writerId;
    delete documentValue.meta?.revision;
    documentValue.meta ||= {};
    documentValue.meta.paletteFavorites = clone(state.favorites[kind]);
    if (kind === 'item' && scope === 'filtered') {
      let count = 0, refs = 0, skipped = 0;
      const allIds = new Set(state.items.map(item => item.id));
      const allNames = new Set(state.items.map(item => normalizeText(item.name)).filter(Boolean));
      for (let index = 0; index < state.itemPresets.length; index++) {
        const original = state.itemPresets[index], exported = documentValue.presets.find(preset => preset.id === original.id);
        if (!exported) { skipped++; continue; }
        const removed = normalizePresetRefs(original.itemIds).filter(id => allIds.has(id)).length + normalizePresetRefs(original.itemNames).filter(name => allNames.has(name)).length - exported.itemIds.length - exported.itemNames.length;
        if (removed) { count++; refs += removed; }
      }
      const notices = [];
      if (count) notices.push(`プリセット${count}件は、絞り込み外のアイテム${refs}件を除いて書き出しました。`);
      if (skipped) notices.push(`書き出さなかったプリセット ${skipped} 件。`);
      if (notices.length) showToast(notices.join(''));
    }
    const json = JSON.stringify(documentValue, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const scopeSuffix = scope === 'filtered' ? '-filtered' : '';
    anchor.download = `ytsheet-ar2e-${kind}${scopeSuffix}-${formatDateForFilename()}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

async function downloadRawStoredDocument(kind) {
    try {
      const value = await storageGet(STORAGE_KEYS[kind]);
      if (value == null) throw new Error('保存データを読み出せませんでした。');
      const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
      const anchor = createElement('a');
      anchor.href = url;
      anchor.download = `ar2e-recovery-${kind}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) { showToast(`元データを書き出せません: ${formatUserError(error)}`); }
  }

function recoveryArchiveDocument(value) {
    const original = clone(value.document);
    if (original && !Array.isArray(original) && typeof original === 'object') {
      // Unknown metadata belongs to the protected original too; never rewrite its shape.
      if (Object.hasOwn(original, 'meta') && (!original.meta || typeof original.meta !== 'object' || Array.isArray(original.meta))) return original;
      if (original.meta?.paletteFavorites != null && !Array.isArray(original.meta.paletteFavorites)) return original;
      original.meta = { ...original.meta, paletteFavorites: uniqueValues([...(original.meta?.paletteFavorites || []), ...(Array.isArray(value.favorites) ? value.favorites : [])]) };
    }
    return original;
  }

function downloadRecoveryArchive(key, value) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(recoveryArchiveDocument(value), null, 2)], { type: 'application/json' }));
    const anchor = createElement('a'); anchor.href = url; anchor.download = `${key}.json`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
  }

function renderRecoveryArchives(kind, refreshUsage = () => {}) {
    const section = createElement('div', 'ytar2e-recovery-archives');
    storageGetAll().then(values => {
      for (const [key, value] of Object.entries(values).filter(([key]) => key.startsWith(`ytar2e_recovery_${kind}_`))) {
        if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, 'document')) continue;
        const row = createElement('div', 'ytar2e-section');
        row.dataset.archiveKey = key;
        const createdAt = formatBackupTime({ meta: { createdAt: value.createdAt } }) || key;
        row.appendChild(createElement('p', 'ytar2e-data-help', `退避した元データ: ${createdAt}`));
        const actions = createElement('div', 'ytar2e-actions');
        const download = createElement('button', 'ytar2e-button', 'この退避データを書き出す');
        download.type = 'button';
        download.addEventListener('click', () => downloadRecoveryArchive(key, value));
        actions.appendChild(download);
        const remove = createElement('button', 'ytar2e-button', 'この退避データを削除');
        remove.type = 'button';
        remove.addEventListener('click', async () => {
          if (!window.confirm(`この退避データ（${createdAt}）を書き出し、ファイルに保存済みであることを確認してください。この退避データを削除して容量を空けますか？現在のDBと他の退避データは残ります。`)) return;
          remove.disabled = true;
          try {
            if (JSON.stringify(await storageGet(key)) !== JSON.stringify(value)) throw new Error('退避データが変更されています。画面を開き直してください。');
            await storageRemove(key);
            row.remove();
            await refreshUsage();
            showToast('選択した退避データを削除しました。');
          } catch (error) { showToast(`退避データを削除できません: ${formatUserError(error)}`); }
          finally { remove.disabled = false; }
        });
        actions.appendChild(remove);
        row.appendChild(actions);
        section.appendChild(row);
      }
    }).catch(error => { section.textContent = `退避データを読み出せません: ${formatUserError(error)}`; });
    return section;
  }

async function downloadRecoveryArchives(kind) {
    try {
      const values = await storageGetAll();
      const entries = Object.entries(values).filter(([key, value]) => key.startsWith(`ytar2e_recovery_${kind}_`) && value && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, 'document'));
      if (!entries.length) { showToast('退避した元データはありません。'); return; }
      for (const [key, value] of entries) downloadRecoveryArchive(key, value);
    } catch (error) { showToast(`退避データを書き出せません: ${formatUserError(error)}`); }
  }
