'use strict';

function inspectImportInput(kind, input) {
    let raw = clone(parseInputDocument(input));
    const issues = [];
    let versionIssue = '';
    try { if (documentSchemaVersion(raw) > CURRENT_SCHEMA_VERSION) versionIssue = `版番号 ${raw.schemaVersion} → ${CURRENT_SCHEMA_VERSION}`; }
    catch (_) { versionIssue = `版番号 ${raw?.schemaVersion} → ${CURRENT_SCHEMA_VERSION}`; }
    if (versionIssue && raw && !Array.isArray(raw)) raw.schemaVersion = CURRENT_SCHEMA_VERSION;
    const migrate = kind === 'skill' ? migrateSkillDocument : kind === 'item' ? migrateItemDocument : migrateEquipmentDocument;
    raw = migrate(raw, []);
    const key = importRecordsKey(kind);
    const invalid = new Set();
    if (versionIssue) issues.push(versionIssue);
    raw[key] = raw[key].map((record, index) => {
      const notes = [];
      if (!record || typeof record !== 'object' || Array.isArray(record)) { notes.push('レコード → 空のレコード'); record = {}; }
      if (typeof record.name !== 'string') {
        const name = record.name == null ? '' : String(record.name);
        notes.push(`名前 ${JSON.stringify(record.name)} → ${name ? JSON.stringify(name) : '空名'}`);
        record.name = name;
      } else if (!record.name.trim()) { notes.push(`名前 ${JSON.stringify(record.name)} → 空名`); record.name = ''; }
      if (record.id != null && !['string', 'number'].includes(typeof record.id)) { notes.push('ID → 新規ID'); delete record.id; }
      if (kind === 'equipment') {
        const slots = typeof record.slots === 'string' ? record.slots.split(/[,\s]+/) : record.slots || [];
        if (!Array.isArray(slots) || slots.some(slot => normalizeText(slot) && !Object.keys(SLOT_DEFS).some(key => key.toLowerCase() === normalizeText(slot).toLowerCase()))) notes.push(`部位 ${JSON.stringify(record.slots)} → 未対応の部位を除く`);
      }
      if (kind === 'item') {
        if (!['', 'item', 'mount', 'アイテム', '乗物'].includes(normalizeText(record.kind).toLowerCase())) notes.push(`区分 ${record.kind} → アイテム`);
        if (!['', 'none', 'capacity', 'zeroweight', 'なし', '携帯可能重量を増やす', '指定アイテムの重量を0扱い'].includes(normalizeText(record.storage?.mode).toLowerCase())) notes.push(`収納方式 ${record.storage.mode} → なし`);
      }
      if (kind === 'skill') for (const [field, fallback] of [['slMax', 1], ['cost', 0]]) {
        const number = Number(normalizeText(record[field]).normalize('NFKC'));
        if (normalizeText(record[field]) && Number.isFinite(number) && (number < fallback || (field === 'slMax' && !Number.isInteger(number)))) notes.push(`${field} ${record[field]} → ${field === 'slMax' ? Math.max(1, Math.trunc(number)) : 0}`);
      }
      if (notes.length) { invalid.add(index); issues.push(`${index + 1}件目: ${notes.join(' / ')}`); }
      return record;
    });
    return { raw, key, invalid, issues };
  }

function chooseImportRepair(issues) {
    return new Promise(resolve => {
      const dialog = createElement('dialog', 'ytar2e-import-repair');
      dialog.setAttribute('aria-label', '取り込みデータの不備');
      dialog.appendChild(createElement('p', '', '取り込む前に不備と修正内容を確認してください。'));
      const list = createElement('ul');
      for (const issue of issues) list.appendChild(createElement('li', '', issue));
      dialog.appendChild(list);
      const finish = choice => { dialog.close(); dialog.remove(); resolve(choice); };
      for (const [choice, label] of [['defaults', '既定値に直して全件取り込む'], ['exclude', '該当レコードだけ除いて取り込む'], ['cancel', '中止']]) {
        const button = createElement('button', 'ytar2e-button', label);
        button.type = 'button'; button.addEventListener('click', () => finish(choice)); dialog.appendChild(button);
      }
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish('cancel'); });
      document.body.appendChild(dialog); dialog.showModal();
    });
  }

async function prepareImportInput(kind, input) {
    const inspection = inspectImportInput(kind, input);
    if (inspection.raw[inspection.key].length > 10000 && !confirmLargeImport('データが10000件を超えています。')) throw new Error('取り込みを中止しました。');
    if (inspection.issues.length) {
      const choice = await chooseImportRepair(inspection.issues);
      if (choice === 'cancel') throw new Error('取り込みを中止しました。');
      if (choice === 'exclude') inspection.raw[inspection.key] = inspection.raw[inspection.key].filter((_, index) => !inspection.invalid.has(index));
    }
    const normalized = normalizeByKind(kind, inspection.raw, { stored: true });
    normalized.warnings.push(...inspection.issues);
    return normalized;
  }

function selectedImportKinds(input, kind) {
    let kinds;
    try { kinds = detectImportKinds(input); }
    catch (error) { if (!Array.isArray(input)) throw error; kinds = [kind]; }
    if (kinds.length === 1 && kinds[0] !== kind) throw new Error('中身が選択中と別の種類です。種類を切り替えて取り込んでください。');
    if (!kinds.includes(kind)) throw new Error('選択中の種類がファイルにありません。');
    return kinds.filter(value => value !== kind);
  }

function mergeImportedFavorites(kind, documentValue) {
    state.favorites[kind] = uniqueValues([...state.favorites[kind], ...(Array.isArray(documentValue.meta?.paletteFavorites) ? documentValue.meta.paletteFavorites : [])]);
    cleanupFavoritesForKind(kind);
  }

async function recoverProtectedDocument(kind, normalized) {
    const purpose = normalized ? '保護DBへのJSON取り込み' : '保護DBの同梱データ復旧';
    try {
      assertNoPendingFileSave(kind, purpose);
      if (!state.blockedKinds[kind]) throw new Error('この種類は保護状態ではありません。通常の取り込みを使ってください。');
      normalized ||= await loadBundledDocument(kind);
      const original = await storageGet(STORAGE_KEYS[kind]);
      if (original == null) throw new Error('元データを読み出せないため中止しました。');
      const archiveKey = `ytar2e_recovery_${kind}_${generateId()}`;
      let archivedToFile = false;
      try { await storageSet(archiveKey, { document: original, favorites: clone(state.favorites[kind]), createdAt: nowIso() }); }
      catch (_) {
        const handle = await chooseSaveFile({ suggestedName: `ar2e-recovery-${kind}.json`, types: [{ description: 'JSON recovery', accept: { 'application/json': ['.json'] } }] }, '元データを保存領域の別キーへ退避できません。元データをJSONファイルへ保存し、書き込み完了後に使い始めます。中止した場合は元データを保護したまま残します。', { kind, purpose, fallbackLabel: '元データを書き出す' });
        const writable = await handle.createWritable();
        await writable.write(JSON.stringify(recoveryArchiveDocument({ document: original, favorites: state.favorites[kind] }), null, 2));
        await writable.close();
        archivedToFile = true;
      }
      if (JSON.stringify(await storageGet(STORAGE_KEYS[kind])) !== JSON.stringify(original)) throw new Error('退避中に元データが変わりました。もう一度実行してください。');
      state.revisions[kind] = Number(original.meta?.revision) || 0;
      state.blockedKinds[kind] = false;
      state.externalUpdates[kind] = false;
      state.observedRevisions[kind] = state.revisions[kind];
      if (!await writeMirrorDocument(kind, normalized.document)) { state.blockedKinds[kind] = true; throw new Error('新しいDBを保存できませんでした。元データと退避データを保護しています。'); }
      assignDocument(kind, normalized, '元データを退避して復旧', true);
      mergeImportedFavorites(kind, normalized.document);
      await persistFavorites();
      clearRuntimeWarning(`load-${kind}`);
      showToast(archivedToFile ? '元データをJSONファイルへ保存して使い始めました。' : '元データを別キーへ退避して使い始めました。データ管理から退避JSONを書き出せます。');
      renderCurrentTab();
      return normalized;
    } catch (error) { showToast(`復旧できませんでした: ${formatUserError(error)}`); throw error; }
  }

async function replaceDocumentFromInput(kind, input, label, dirty, options = {}) {
    const purpose = options.stored ? 'バックアップの復元' : 'JSONの置換';
    assertNoPendingFileSave(kind, purpose);
    const parsed = parseInputDocument(input);
    const ignored = selectedImportKinds(parsed, kind);
    const normalized = options.stored ? normalizeByKind(kind, parsed, options) : await prepareImportInput(kind, parsed);
    if (ignored.length) normalized.warnings.push(`読まなかった種類: ${ignored.map(value => KIND_LABELS[value]).join('、')}`);
    if (!await flushPersistMirror(kind)) {
      throw new Error('現在のブラウザ保存データを退避できませんでした。先にJSONをダウンロードしてください。');
    }
    await saveBackup(kind, { required: true, purpose });
    if (!await writeMirrorDocument(kind, normalized.document)) throw new Error('置換データを保存できなかったため、変更を中止しました。');
    assignDocument(kind, normalized, label, dirty);
    mergeImportedFavorites(kind, normalized.document);
    await persistFavorites();
    if (!await persistOrWarn(kind)) {
      throw new Error('ブラウザ保存に失敗しました');
    }
    renderCurrentTab();
    return normalized;
  }

async function restoreBundledDocument(kind = state.activeKind) {
    assertNoPendingFileSave(kind, '同梱データへの復帰');
    const normalized = await loadBundledDocument(kind);
    const label = `${bundledPath(kind)} から再読込`;
    if (!await flushPersistMirror(kind)) {
      throw new Error('現在のブラウザ保存データを退避できませんでした。先にJSONをダウンロードしてください。');
    }
    await saveBackup(kind, { required: true, purpose: '同梱データへの復帰' });
    if (!await writeMirrorDocument(kind, normalized.document)) throw new Error('置換データを保存できなかったため、変更を中止しました。');
    assignDocument(kind, normalized, label, false);
    mergeImportedFavorites(kind, normalized.document);
    await persistFavorites();
    state.fileHandles[kind] = null;
    state.fileHandleNames[kind] = '';
    await deleteFileHandle(kind);
    if (!await persistOrWarn(kind)) {
      throw new Error('ブラウザ保存に失敗しました');
    }
    renderCurrentTab();
    return normalized;
  }

async function replaceEquipmentFromDocument(input, label, dirty) {
    return replaceDocumentFromInput('equipment', input, label, dirty);
  }

async function replaceSkillFromDocument(input, label, dirty) {
    return replaceDocumentFromInput('skill', input, label, dirty);
  }

function importRecordsKey(kind) {
    return kind === 'skill' ? 'skills' : kind === 'item' ? 'items' : 'equipment';
  }

function mergeImportDocuments(kind, sources, baseDocument, skipDuplicates) {
    const merged = clone(baseDocument);
    const recordsKey = importRecordsKey(kind);
    const records = merged[recordsKey];
    const ids = new Set(records.map(record => record.id));
    const contentIds = new Map();
    for (const record of records) {
      const key = duplicateRecordKey(record);
      if (!contentIds.has(key)) contentIds.set(key, record.id);
    }
    const presets = kind === 'item' ? (merged.presets || (merged.presets = [])) : [];
    const presetIds = new Set(presets.map(preset => preset.id));
    const presetKeys = new Set(presets.map(duplicateRecordKey));
    const reports = [];
    for (const source of sources) {
      const remappedIds = new Map();
      const report = { kind, label: source.label, count: 0, presetCount: 0, skippedCount: 0, skippedPresetCount: 0 };
      for (const record of source.document[recordsKey]) {
        const key = duplicateRecordKey(record);
        if (skipDuplicates && contentIds.has(key)) {
          remappedIds.set(record.id, contentIds.get(key));
          report.skippedCount += 1;
          continue;
        }
        const copy = clone(record);
        if (ids.has(copy.id)) {
          copy.id = generateId();
          stampNewRecord(copy);
        }
        remappedIds.set(record.id, copy.id);
        ids.add(copy.id);
        if (!contentIds.has(key)) contentIds.set(key, copy.id);
        records.push(copy);
        report.count += 1;
      }
      for (const preset of kind === 'item' ? source.document.presets || [] : []) {
        const copy = clone(preset);
        copy.itemIds = uniqueValues((copy.itemIds || []).map(id => remappedIds.get(id) || id));
        const key = duplicateRecordKey(copy);
        if (skipDuplicates && presetKeys.has(key)) {
          report.skippedPresetCount += 1;
          continue;
        }
        if (presetIds.has(copy.id)) {
          copy.id = generateId();
          stampNewRecord(copy);
        }
        presetIds.add(copy.id);
        presetKeys.add(key);
        presets.push(copy);
        report.presetCount += 1;
      }
      reports.push(report);
      const favorites = Array.isArray(source.document.meta?.paletteFavorites) ? source.document.meta.paletteFavorites : [];
      merged.meta ||= {};
      merged.meta.paletteFavorites = uniqueValues([...(merged.meta.paletteFavorites || []), ...favorites.map(id => remappedIds.get(id) || id)]);
    }
    if (kind === 'item') merged.presets = resolvePresetReferences(presets, records);
    return { document: merged, sourceDocument: clone(baseDocument), reports };
  }

async function applyMergedImport(kind, merged, label, mode, warnings) {
    if (mode === 'replace') {
      assertNoPendingFileSave(kind, 'JSONの置換');
      const original = currentDocument(kind);
      if (!await flushPersistMirror(kind)) throw new Error('現在のDBを保存できませんでした。');
      await saveBackup(kind, { required: true, purpose: 'JSONの置換' });
      if (state.externalUpdates[kind] || JSON.stringify(currentDocument(kind)) !== JSON.stringify(original)) {
        throw new Error('取り込み中にDBが変更されました。もう一度ファイルを取り込んでください。');
      }
      if (!await writeMirrorDocument(kind, merged.document)) throw new Error('取り込んだDBを保存できませんでした。');
      assignDocument(kind, { document: merged.document, warnings }, label, true);
      mergeImportedFavorites(kind, merged.document);
      await persistFavorites();
      renderCurrentTab();
    } else if (merged.reports.some(report => report.count || report.presetCount)) {
      if (state.externalUpdates[kind]) throw new Error('他のタブの更新を再読込してから取り込んでください。');
      if (!await flushPersistMirror(kind)) throw new Error('現在のDBを保存できませんでした。');
      await saveBackup(kind);
      if (JSON.stringify(currentDocument(kind)) !== JSON.stringify(merged.sourceDocument)) {
        throw new Error('取り込み中にDBが変更されました。もう一度ファイルを取り込んでください。');
      }
      if (!await writeMirrorDocument(kind, merged.document)) throw new Error('取り込んだDBを保存できませんでした。');
      assignDocument(kind, { document: merged.document, warnings }, `${label} から追加`, true);
      mergeImportedFavorites(kind, merged.document);
      await persistFavorites();
      renderCurrentTab();
    }
    return merged.reports;
  }

async function appendDocumentFromInput(kind, input, label) {
    selectedImportKinds(parseInputDocument(input), kind);
    const normalized = await prepareImportInput(kind, input);
    const merged = mergeImportDocuments(kind, [{ ...normalized, label }], currentDocument(kind), state.skipDuplicateImports);
    await applyMergedImport(kind, merged, label, 'append', normalized.warnings);
    return { ...merged.reports[0], warnings: normalized.warnings };
  }

async function appendEquipmentFromDocument(input, label) {
    return appendDocumentFromInput('equipment', input, label);
  }

async function appendSkillFromDocument(input, label) {
    return appendDocumentFromInput('skill', input, label);
  }

async function appendItemFromDocument(input, label) {
    return appendDocumentFromInput('item', input, label);
  }

async function importEquipmentDocument(input, label, mode) {
    if (mode === 'replace') {
      const normalized = await replaceEquipmentFromDocument(input, label, true);
      return {
        count: normalized.document.equipment.length,
        warnings: normalized.warnings,
        mode: 'replace'
      };
    }
    const appended = await appendEquipmentFromDocument(input, label);
    return {
      ...appended,
      mode: 'append'
    };
  }

async function importSkillDocument(input, label, mode) {
    if (mode === 'replace') {
      const normalized = await replaceSkillFromDocument(input, label, true);
      return {
        count: normalized.document.skills.length,
        warnings: normalized.warnings,
        mode: 'replace'
      };
    }
    const appended = await appendSkillFromDocument(input, label);
    return {
      ...appended,
      mode: 'append'
    };
  }

async function importItemDocument(input, label, mode) {
    if (mode === 'replace') {
      const normalized = await replaceDocumentFromInput('item', input, label, true);
      return {
        count: normalized.document.items.length,
        warnings: normalized.warnings,
        mode: 'replace'
      };
    }
    const appended = await appendItemFromDocument(input, label);
    return {
      ...appended,
      mode: 'append'
    };
  }
