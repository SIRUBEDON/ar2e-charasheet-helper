'use strict';






function renderSkillEditTab() {
    const container = state.els.content;
    clearElement(container);
    renderRuntimeWarnings(container);

    const searchPanel = createElement('div', 'ytar2e-search-panel ytar2e-section');
    const searchHeader = createElement('div', 'ytar2e-search-header');
    const count = createElement('div', 'ytar2e-result-summary');
    count.setAttribute('aria-live', 'polite');
    const { searchWrap, searchInput } = createSearchField('スキルを検索（名前・取得元・種族・分類・効果）', state.skillSearchQuery);
    searchHeader.appendChild(searchWrap);
    searchPanel.appendChild(searchHeader);
    const quickChips = createElement('div', 'ytar2e-quick-chips');
    searchPanel.appendChild(quickChips);
    const toolbar = createElement('div', 'ytar2e-toolbar-secondary');
    const sortSelect = createSelectFromOptions(SKILL_SORT_OPTIONS, state.skillSort, 'sort');
    const viewSelect = createViewSelect(state.skillEditView);
    toolbar.appendChild(count);
    toolbar.appendChild(createCompactControl('並び順', sortSelect, 'ytar2e-control-sort'));
    toolbar.appendChild(createCompactControl('表示', viewSelect, 'ytar2e-control-view'));
    searchPanel.appendChild(toolbar);

    const addRow = createElement('div', 'ytar2e-toolbar-add');
    const addGroup = createElement('div', 'ytar2e-add-group');
    const addPresetSelect = createInputPresetSelect(SKILL_INPUT_PRESETS, 'skill-add-preset', 'プリセットなし');
    const addButton = setButtonContent(createElement('button', 'ytar2e-button ytar2e-button-primary ytar2e-add-button'), 'plus', '追加');
    addButton.type = 'button';
    addButton.title = 'スキルをDBへ追加（プリセットを選ぶと初期値を入れた状態で開きます）';
    addButton.addEventListener('click', () => {
      if (hasChangedEditDraft('skill') && !window.confirm('編集中の下書きを破棄して追加を始めますか？')) return;
      state.skillEditingId = '';
      state.skillEditDraft = applySkillInputPresetToDraft(createBlankSkill(), findInputPreset(SKILL_INPUT_PRESETS, addPresetSelect.value));
      renderCurrentTab();
    });
    addGroup.appendChild(createCompactControl('追加プリセット', addPresetSelect, 'ytar2e-control-preset'));
    addGroup.appendChild(addButton);
    addRow.appendChild(addGroup);
    searchPanel.appendChild(addRow);
    container.appendChild(searchPanel);

    const chipHost = createElement('div', 'ytar2e-section');
    container.appendChild(chipHost);

    const list = createElement('div');
    const rerenderList = () => {
      state.filterKeys ||= {};
      const filterKey = JSON.stringify([state.skillSearchQuery, state.skillFilters, state.skillSort, state.searchSlot]);
      if (state.filterKeys.skill !== filterKey) state.skillManageLimit = RESULT_PAGE_SIZE;
      state.filterKeys.skill = filterKey;
      const reset = container.querySelector('.ytar2e-filter-reset');
      if (reset) reset.disabled = !state.skillSearchQuery && !activeSkillConditionCount();
      clearElement(chipHost);
      renderSkillFilterChips(chipHost, renderCurrentTab);
      renderQuickChips(quickChips, 'skill', renderCurrentTab);
      const results = filterSkillsForManage(state.skills);
      count.textContent = resultSummaryText(results.length, state.skillManageLimit, state.skills.length);
      count.title = resultSummaryTitle(results.length, state.skillManageLimit, state.skills.length);
      clearElement(list);
      list.className = 'ytar2e-list ytar2e-section';
      list.classList.add(`ytar2e-list-${state.skillEditView}`);
      for (const item of results.slice(0, state.skillManageLimit)) {
        const card = createSkillCard(item, state.skillEditView);
        card.classList.toggle('ytar2e-selected', item.id === state.skillEditingId);
        appendCardFavorite(card, createFavoriteButton('skill', item, rerenderList));
        const { tools, primary } = createCardActions(card);

        const applyButton = setButtonContent(createElement('button', 'ytar2e-button ytar2e-button-primary'), 'arrow', '空き欄へ追加');
        applyButton.type = 'button';
        applyButton.title = 'シートのスキル欄の空き行へ転記します';
        applyButton.addEventListener('click', () => {
          if (performSheetActionWithUndo('スキルを転記しました', () => applySkillToEmptyRow(item))) {
  
          } else {
            showToast('スキル欄を追加できませんでした');
          }
        });
        primary.appendChild(applyButton);

        const editButton = createIconButton('edit', '編集');
        editButton.addEventListener('click', () => {
          if (hasChangedEditDraft('skill') && !window.confirm('編集中の下書きを破棄して別の編集を始めますか？')) return;
          state.skillEditingId = item.id;
          state.skillEditDraft = clone(item);
          renderCurrentTab();
        });
        tools.appendChild(editButton);

        const duplicateButton = createIconButton('copy', '複製');
        duplicateButton.addEventListener('click', event => runDocumentAction('skill', event.currentTarget, async () => {
          const copy = cloneForDuplicate(item);
          copy.name = `${copy.name || 'スキル'} コピー`;
          state.skills.push(copy);
          state.skillDirty = true;
          if (!await persistOrWarn('skill')) return;
          showToast('複製しました');
          renderCurrentTab();
        }));
        tools.appendChild(duplicateButton);

        const deleteButton = createIconButton('trash', '削除', 'ytar2e-button-danger');
        deleteButton.addEventListener('click', event => runDocumentAction('skill', event.currentTarget, async () => {
          const deleted = clone(item);
          const deletedIndex = state.skills.findIndex(entry => entry.id === item.id);
          const wasFavorite = isFavorite('skill', item.id);
          state.skills = state.skills.filter(entry => entry.id !== item.id);
          removeFavorite('skill', item.id);
          await persistFavorites();
          if (state.skillEditingId === item.id) {
            state.skillEditingId = '';
            state.skillEditDraft = null;
          }
          state.skillDirty = true;
          if (!await persistOrWarn('skill')) return;
          showUndoToast('削除しました', () => runDocumentAction('skill', null, async () => {
            const insertAt = deletedIndex >= 0 ? Math.min(deletedIndex, state.skills.length) : state.skills.length;
            state.skills.splice(insertAt, 0, deleted);
            if (wasFavorite) setFavorite('skill', deleted.id, true);
            await persistFavorites();
            state.skillDirty = true;
            if (!await persistOrWarn('skill')) return;
            showToast('元に戻しました');
            renderCurrentTab();
          }));
          renderCurrentTab();
        }));
        tools.appendChild(deleteButton);
        if (state.skillEditingId === item.id && state.skillEditDraft) {
          card.appendChild(renderSkillEditForm(state.skillEditDraft, true));
        }
        list.appendChild(card);
      }
      appendShowMoreButton(list, results.length, state.skillManageLimit, () => {
        state.skillManageLimit += RESULT_PAGE_SIZE;
        rerenderList();
      });
      if (results.length === 0) {
        list.appendChild(createElement('div', 'ytar2e-empty', state.skills.length === 0 ? 'スキルデータがありません' : '条件に合うスキルがありません'));
      }
    };

    const debouncedSkillSearch = debounce(() => {
      if (!searchInput.isConnected) return;
      searchInput.dataset.searchPending = 'false';
      state.skillSearchQuery = searchInput.value;
      state.skillManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    }, SEARCH_RENDER_DELAY);
    const updateSearch = () => { state.skillSearchQuery = searchInput.value; state.skillManageLimit = RESULT_PAGE_SIZE; searchInput.dataset.searchPending = 'true'; debouncedSkillSearch(); };
    searchInput.addEventListener('input', event => { if (!event.isComposing) updateSearch(); });
    searchInput.addEventListener('compositionend', updateSearch);
    sortSelect.addEventListener('change', () => {
      state.skillSort = sortSelect.value;
      state.skillManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    });
    viewSelect.addEventListener('change', () => {
      state.skillEditView = viewSelect.value;
      saveViewModes();
      state.skillManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    });

    container.appendChild(renderSkillFilterControls(rerenderList, renderCurrentTab));

    if (state.skillEditDraft && !state.skillEditingId) {
      container.appendChild(renderSkillEditForm(state.skillEditDraft, false));
    }

    container.appendChild(renderSkillBulkAddSection());
    container.appendChild(list);
    rerenderList();
  }

function renderSkillBulkAddSection() {
    const details = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    const summary = createElement('summary', '', 'まとめて追加');
    details.appendChild(summary);
    const help = createElement('div', 'ytar2e-card-meta', '表に入力したスキルを既存DBへ追加します。候補にない語も直接入力できます。');
    details.appendChild(help);

    ensureDatalist('ytar2e-list-skill-bulk-timing', readDatalistOptions('list-timing', SKILL_TIMINGS));
    ensureDatalist('ytar2e-list-skill-bulk-roll', readDatalistOptions('list-roll', SKILL_ROLLS));
    ensureDatalist('ytar2e-list-skill-bulk-target', readDatalistOptions('list-target', SKILL_TARGETS));
    ensureDatalist('ytar2e-list-skill-bulk-range', readDatalistOptions('list-range', SKILL_RANGES));
    ensureDatalist('ytar2e-list-skill-bulk-reqd', readDatalistOptions('list-reqd', SKILL_REQDS));
    ensureDatalist('ytar2e-list-skill-bulk-race', getSkillRaceOptions());
    ensureDatalist('ytar2e-list-skill-bulk-category', SKILL_CATEGORIES.filter(Boolean));
    ensureDatalist('ytar2e-list-skill-bulk-source', getSkillSourceInputOptions());

    const columns = 'minmax(160px, 1.4fr) minmax(72px, 0.55fr) minmax(132px, 1fr) minmax(120px, 0.95fr) minmax(126px, 1fr) minmax(110px, 0.85fr) minmax(72px, 0.55fr) minmax(124px, 0.95fr) minmax(132px, 1fr) minmax(126px, 1fr) minmax(112px, 0.9fr) minmax(230px, 1.8fr) 34px';
    const minWidth = '1680px';
    const sheet = createElement('div', 'ytar2e-sheet-add');
    sheet.appendChild(createBulkSheetHeader(['名称', 'SL上限', 'タイミング', '判定', '対象', '射程', 'コスト', '使用条件', '取得元', '種族', '分類', '効果', ''], columns, minWidth));
    const rowsHost = createElement('div', 'ytar2e-sheet-body');
    const rows = [];
    const fieldOrder = ['name', 'slMax', 'timing', 'roll', 'target', 'range', 'cost', 'reqd', 'source', 'raceName', 'category', 'effect'];

    const addSheetRow = () => {
      const row = createElement('div', 'ytar2e-sheet-row');
      applyBulkSheetLayout(row, columns, minWidth);
      const controls = { row, fields: {} };
      controls.fields.name = createBulkSheetInput('name', '名称');
      controls.fields.slMax = createBulkSheetInput('slMax', '1', null, 'numeric');
      controls.fields.timing = createBulkSheetInput('timing', 'メジャー', 'ytar2e-list-skill-bulk-timing');
      controls.fields.roll = createBulkSheetInput('roll', '自動成功', 'ytar2e-list-skill-bulk-roll');
      controls.fields.target = createBulkSheetInput('target', '単体', 'ytar2e-list-skill-bulk-target');
      controls.fields.range = createBulkSheetInput('range', '20m', 'ytar2e-list-skill-bulk-range');
      controls.fields.cost = createBulkSheetInput('cost', '0', null, 'numeric');
      controls.fields.reqd = createBulkSheetInput('reqd', 'シーン1回', 'ytar2e-list-skill-bulk-reqd');
      controls.fields.source = createBulkSheetInput('source', '例: ウォーロード', 'ytar2e-list-skill-bulk-source');
      controls.fields.raceName = createBulkSheetInput('raceName', 'ヒューリン', 'ytar2e-list-skill-bulk-race');
      controls.fields.category = createBulkSheetInput('category', '魔術', 'ytar2e-list-skill-bulk-category');
      controls.fields.effect = createBulkSheetInput('effect', '効果');
      fieldOrder.forEach(name => appendBulkSheetCell(row, controls.fields[name]));
      attachBulkSheetPasteToFields(controls, fieldOrder, rows, addSheetRow);
      appendBulkSheetCell(row, createBulkSheetRemoveButton(rows, controls, row, addSheetRow));
      rows.push(controls);
      rowsHost.appendChild(row);
    };

    for (let index = 0; index < bulkInitialRowCount('skill'); index += 1) addSheetRow();
    sheet.appendChild(rowsHost);
    details.appendChild(sheet);

    const sheetActions = createElement('div', 'ytar2e-actions');
    const addRowButton = createElement('button', 'ytar2e-button', '行追加');
    addRowButton.type = 'button';
    addRowButton.addEventListener('click', () => addSheetRow());
    const addFromSheetButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '表から追加');
    addFromSheetButton.type = 'button';
    addFromSheetButton.addEventListener('click', event => runDocumentAction('skill', event.currentTarget, async () => {
      const skills = [];
      for (const controls of rows) {
        const fields = controls.fields;
        if (!rowHasBulkInput(fields, ['name', 'slMax', 'timing', 'roll', 'target', 'range', 'cost', 'reqd', 'source', 'raceName', 'category', 'effect'])) continue;
        skills.push({
          name: fields.name.value,
          slMax: fields.slMax.value,
          timing: fields.timing.value,
          roll: fields.roll.value,
          target: fields.target.value,
          range: fields.range.value,
          cost: fields.cost.value,
          reqd: fields.reqd.value,
          source: fields.source.value,
          raceName: fields.raceName.value,
          category: fields.category.value,
          effect: fields.effect.value
        });
      }
      if (skills.length === 0) {
        showToast('追加する行を入力してください');
        return;
      }
      try {
        const result = await appendSkillFromDocument({ schemaVersion: CURRENT_SCHEMA_VERSION, skills }, '表形式まとめ追加');
        rows.splice(0, rows.length);
        clearElement(rowsHost);
        for (let index = 0; index < 6; index += 1) addSheetRow();
        showToast(`${result.count}件追加しました`);
        renderCurrentTab({ resetBulk: 'skill' });
      } catch (error) {
        showToast(`追加できませんでした: ${formatUserError(error)}`);
      }
    }));
    sheetActions.appendChild(addRowButton);
    sheetActions.appendChild(addFromSheetButton);
    details.appendChild(sheetActions);

    details.appendChild(createJsonPasteDetails(
      '外部で作ったスキルデータを既存DBへ追加するときに使います。',
      '[{"name":"サンプル攻撃スキル","slMax":1,"timing":"メジャー","source":"general"},{"name":"サンプル種族スキル","source":"race","raceName":"サンプル種族"}]',
      async textarea => {
        try {
          const result = await appendSkillFromDocument(textarea.value, '貼り付けJSON');
          textarea.value = '';
          showToast(`${result.count}件追加しました`);
        renderCurrentTab({ resetBulk: 'skill' });
        } catch (error) {
          showToast(`追加できませんでした: ${formatUserError(error)}`);
        }
      }
    ));
    return details;
  }

function renderSkillEditForm(item, embedded) {
    const form = createElement('form', embedded ? 'ytar2e-inline-form' : 'ytar2e-card');
    bindEditDraft(form, item);
    form.addEventListener('submit', event => {
      event.preventDefault();
      runDocumentAction('skill', form.querySelector('[type="submit"]'), () => saveSkillEditForm(form));
    });

    form.appendChild(createElement('h3', 'ytar2e-card-title', state.skillEditingId ? 'スキルを編集' : 'スキルを追加'));

    const presetSection = createElement('div', 'ytar2e-grid ytar2e-section');
    appendInputPresetApplyControl(presetSection, 'プリセット適用', 'skill-form-preset', SKILL_INPUT_PRESETS, preset => {
      applySkillInputPresetToForm(form, preset);
    });
    form.appendChild(presetSection);

    const nameSection = createElement('div', 'ytar2e-section');
    const nameInput = appendLabeledInput(nameSection, '名称 *', 'name', 'text', item.name);
    nameInput.required = true;
    nameInput.addEventListener('invalid', () => nameInput.setCustomValidity('名称を入力してください'));
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
    form.appendChild(nameSection);

    const topGrid = createElement('div', 'ytar2e-grid ytar2e-section');
    appendLabeledInput(topGrid, 'SL上限', 'slMax', 'text', item.slMax);
    appendLabeledDatalistInput(topGrid, 'タイミング', 'timing', readDatalistOptions('list-timing', SKILL_TIMINGS), item.timing);
    appendLabeledDatalistInput(topGrid, '判定', 'roll', readDatalistOptions('list-roll', SKILL_ROLLS), skillFormValue(item.roll));
    appendLabeledDatalistInput(topGrid, '対象', 'target', readDatalistOptions('list-target', SKILL_TARGETS), skillFormValue(item.target));
    appendLabeledDatalistInput(topGrid, '射程', 'range', readDatalistOptions('list-range', SKILL_RANGES), skillFormValue(item.range));
    appendLabeledInput(topGrid, 'コスト', 'cost', 'text', item.cost);
    appendLabeledDatalistInput(topGrid, '使用条件', 'reqd', readDatalistOptions('list-reqd', SKILL_REQDS), skillFormValue(item.reqd));
    appendLabeledDatalistInput(topGrid, '取得元', 'source', getSkillSourceInputOptions(), skillSourceInputValue(item.source), '例: ウォーロード');
    appendLabeledDatalistInput(topGrid, '種族', 'raceName', getSkillRaceOptions(), item.raceName);
    appendLabeledDatalistInput(topGrid, '分類', 'category', SKILL_CATEGORIES.filter(Boolean), skillFormValue(item.category));
    form.appendChild(topGrid);

    const effectSection = createElement('div', 'ytar2e-section');
    appendLabeledTextarea(effectSection, '効果', 'effect', item.effect);
    form.appendChild(effectSection);

    const actions = createElement('div', 'ytar2e-actions');
    const saveButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '保存');
    saveButton.type = 'submit';
    actions.appendChild(saveButton);
    const cancelButton = createElement('button', 'ytar2e-button', 'キャンセル');
    cancelButton.type = 'button';
    cancelButton.addEventListener('click', () => {
      state.skillEditingId = '';
      state.skillEditDraft = null;
      renderCurrentTab();
    });
    actions.appendChild(cancelButton);
    form.appendChild(actions);

    return form;
  }

async function saveSkillEditForm(form) {
    const existing = state.skills.find(item => item.id === state.skillEditingId);
    const timestamp = nowIso();
    const raw = {
      id: state.skillEditingId || generateId(),
      createdAt: existing && isValidIsoTimestamp(existing.createdAt) ? existing.createdAt : timestamp,
      updatedAt: timestamp,
      name: form.elements.name.value,
      slMax: form.elements.slMax.value,
      timing: form.elements.timing.value,
      roll: form.elements.roll.value,
      target: form.elements.target.value,
      range: form.elements.range.value,
      cost: form.elements.cost.value,
      reqd: form.elements.reqd.value,
      source: form.elements.source.value,
      raceName: form.elements.raceName.value,
      category: form.elements.category.value,
      effect: form.elements.effect.value
    };

    const normalized = normalizeSkillDocument({ schemaVersion: CURRENT_SCHEMA_VERSION, skills: [raw] }).document.skills[0];
    if (!normalizeText(normalized.name)) {
      showToast('名称を入力してください');
      return;
    }

    const existingIndex = state.skills.findIndex(item => item.id === state.skillEditingId);
    if (existingIndex >= 0) {
      state.skills.splice(existingIndex, 1, normalized);
    } else {
      state.skills.push(normalized);
    }
    state.skillEditingId = '';
    state.skillEditDraft = null;
    state.skillDirty = true;
    renderCurrentTab();
    if (!await persistOrWarn('skill')) return;
    showToast('保存しました');
  }
