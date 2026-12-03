'use strict';






function renderEditTab() {
    if (state.activeKind === 'skill') {
      renderSkillEditTab();
      return;
    }
    if (state.activeKind === 'item') {
      renderItemEditTab();
      return;
    }

    const container = state.els.content;
    clearElement(container);
    renderRuntimeWarnings(container);

    const searchPanel = createElement('div', 'ytar2e-search-panel ytar2e-section');
    const searchHeader = createElement('div', 'ytar2e-search-header');
    const count = createElement('div', 'ytar2e-result-summary');
    count.setAttribute('aria-live', 'polite');
    const { searchWrap, searchInput } = createSearchField('装備を検索（名前・種別・部位・備考）', state.searchQuery);
    searchHeader.appendChild(searchWrap);
    searchPanel.appendChild(searchHeader);
    const quickChips = createElement('div', 'ytar2e-quick-chips');
    searchPanel.appendChild(quickChips);
    const toolbar = createElement('div', 'ytar2e-toolbar-secondary');
    const sortSelect = createSelectFromOptions(EQUIPMENT_SORT_OPTIONS, state.equipmentSort, 'sort');
    const viewSelect = createViewSelect(state.editView);
    toolbar.appendChild(count);
    toolbar.appendChild(createCompactControl('並び順', sortSelect, 'ytar2e-control-sort'));
    toolbar.appendChild(createCompactControl('表示', viewSelect, 'ytar2e-control-view'));
    searchPanel.appendChild(toolbar);

    const addRow = createElement('div', 'ytar2e-toolbar-add');
    const levelWrap = createElement('label', 'ytar2e-control ytar2e-control-level');
    levelWrap.appendChild(createElement('span', 'ytar2e-label', '現在Lv'));
    const levelInput = createElement('input', 'ytar2e-input');
    levelInput.type = 'number';
    levelInput.min = '1';
    const detectedLevel = detectCharacterLevel();
    levelInput.value = state.characterLevelOverride;
    levelInput.placeholder = detectedLevel > 0 ? `自動: ${detectedLevel}` : '自動';
    levelInput.title = '装備Lvの照合に使います。手入力を優先し、空欄ならシートの現在Lvを使います';
    levelWrap.appendChild(levelInput);
    const addGroup = createElement('div', 'ytar2e-add-group');
    const addPresetSelect = createInputPresetSelect(EQUIPMENT_INPUT_PRESETS, 'equipment-add-preset', 'プリセットなし');
    const addButton = setButtonContent(createElement('button', 'ytar2e-button ytar2e-button-primary ytar2e-add-button'), 'plus', '追加');
    addButton.type = 'button';
    addButton.title = '装備をDBへ追加（プリセットを選ぶと初期値を入れた状態で開きます）';
    addButton.addEventListener('click', () => {
      if (hasChangedEditDraft('equipment') && !window.confirm('編集中の下書きを破棄して追加を始めますか？')) return;
      state.editingId = '';
      state.editDraft = applyEquipmentInputPresetToDraft(createBlankItem(), findInputPreset(EQUIPMENT_INPUT_PRESETS, addPresetSelect.value));
      renderCurrentTab();
    });
    addGroup.appendChild(createCompactControl('追加プリセット', addPresetSelect, 'ytar2e-control-preset'));
    addGroup.appendChild(addButton);
    addRow.appendChild(levelWrap);
    addRow.appendChild(addGroup);
    searchPanel.appendChild(addRow);
    container.appendChild(searchPanel);

    const chipHost = createElement('div', 'ytar2e-section');
    container.appendChild(chipHost);

    const list = createElement('div');
    const rerenderList = () => {
      state.filterKeys ||= {};
      const filterKey = JSON.stringify([state.searchQuery, state.equipmentFilters, state.equipmentSort, state.searchSlot]);
      if (state.filterKeys.equipment !== filterKey) state.equipmentManageLimit = RESULT_PAGE_SIZE;
      state.filterKeys.equipment = filterKey;
      const reset = container.querySelector('.ytar2e-filter-reset');
      if (reset) reset.disabled = !state.searchQuery && !activeEquipmentConditionCount();
      clearElement(chipHost);
      renderEquipmentFilterChips(chipHost, renderCurrentTab);
      renderQuickChips(quickChips, 'equipment', renderCurrentTab);
      const results = filterEquipmentForManage(state.equipment);
      count.textContent = resultSummaryText(results.length, state.equipmentManageLimit, state.equipment.length);
      count.title = resultSummaryTitle(results.length, state.equipmentManageLimit, state.equipment.length);
      clearElement(list);
      list.className = 'ytar2e-list ytar2e-section';
      list.classList.add(`ytar2e-list-${state.editView}`);
      for (const item of results.slice(0, state.equipmentManageLimit)) {
        const card = createEquipmentCard(item, state.editView);
        card.classList.toggle('ytar2e-selected', item.id === state.editingId);
        appendCardFavorite(card, createFavoriteButton('equipment', item, rerenderList));
        const { tools, primary } = createCardActions(card);
        for (const applySlot of getApplySlotsForTarget(item, state.searchSlot)) {
          const applyButton = setButtonContent(createElement('button', 'ytar2e-button ytar2e-button-primary'), 'arrow', `${slotLabel(applySlot)}へ転記`);
          applyButton.type = 'button';
          applyButton.addEventListener('click', () => {
            applyEquipmentToSlotWithUndo(item, applySlot);
          });
          primary.appendChild(applyButton);
        }

        const editButton = createIconButton('edit', '編集');
        editButton.addEventListener('click', () => {
          if (hasChangedEditDraft('equipment') && !window.confirm('編集中の下書きを破棄して別の編集を始めますか？')) return;
          state.editingId = item.id;
          state.editDraft = clone(item);
          renderCurrentTab();
        });
        tools.appendChild(editButton);

        const duplicateButton = createIconButton('copy', '複製');
        duplicateButton.addEventListener('click', event => runDocumentAction('equipment', event.currentTarget, async () => {
          const copy = cloneForDuplicate(item);
          copy.name = `${copy.name || '装備'} コピー`;
          state.equipment.push(copy);
          state.dirty = true;
          if (!await persistOrWarn('equipment')) return;
          showToast('複製しました');
          renderCurrentTab();
        }));
        tools.appendChild(duplicateButton);

        const cashbookButton = createIconButton('coin', '収支へ購入反映');
        cashbookButton.disabled = toInteger(item.price) <= 0;
        cashbookButton.title = cashbookButton.disabled ? '価格が0のため収支へ反映できません' : `収支へ購入反映（${toInteger(item.price)}Gを支出として収支履歴へ追加）`;
        cashbookButton.addEventListener('click', () => {
          if (!appendEquipmentPurchaseToCashbookWithUndo(item)) {
            showToast('収支履歴欄が見つからないか、価格が0です');
          }
        });
        tools.appendChild(cashbookButton);

        const deleteButton = createIconButton('trash', '削除', 'ytar2e-button-danger');
        deleteButton.addEventListener('click', event => runDocumentAction('equipment', event.currentTarget, async () => {
          const deleted = clone(item);
          const deletedIndex = state.equipment.findIndex(entry => entry.id === item.id);
          const wasFavorite = isFavorite('equipment', item.id);
          state.equipment = state.equipment.filter(entry => entry.id !== item.id);
          removeFavorite('equipment', item.id);
          await persistFavorites();
          if (state.editingId === item.id) {
            state.editingId = '';
            state.editDraft = null;
          }
          state.dirty = true;
          if (!await persistOrWarn('equipment')) return;
          showUndoToast('削除しました', () => runDocumentAction('equipment', null, async () => {
            const insertAt = deletedIndex >= 0 ? Math.min(deletedIndex, state.equipment.length) : state.equipment.length;
            state.equipment.splice(insertAt, 0, deleted);
            if (wasFavorite) setFavorite('equipment', deleted.id, true);
            await persistFavorites();
            state.dirty = true;
            if (!await persistOrWarn('equipment')) return;
            showToast('元に戻しました');
            renderCurrentTab();
          }));
          renderCurrentTab();
        }));
        tools.appendChild(deleteButton);
        if (state.editingId === item.id && state.editDraft) {
          card.appendChild(renderEditForm(state.editDraft, true));
        }
        list.appendChild(card);
      }
      appendShowMoreButton(list, results.length, state.equipmentManageLimit, () => {
        state.equipmentManageLimit += RESULT_PAGE_SIZE;
        rerenderList();
      });
      if (results.length === 0) {
        list.appendChild(createElement('div', 'ytar2e-empty', state.equipment.length === 0 ? '装備データがありません' : '条件に合う装備がありません'));
      }
    };

    const debouncedEquipmentSearch = debounce(() => {
      if (!searchInput.isConnected) return;
      searchInput.dataset.searchPending = 'false';
      state.searchQuery = searchInput.value;
      state.equipmentManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    }, SEARCH_RENDER_DELAY);
    const updateSearch = () => { state.searchQuery = searchInput.value; state.equipmentManageLimit = RESULT_PAGE_SIZE; searchInput.dataset.searchPending = 'true'; debouncedEquipmentSearch(); };
    searchInput.addEventListener('input', event => { if (!event.isComposing) updateSearch(); });
    searchInput.addEventListener('compositionend', updateSearch);
    levelInput.addEventListener('change', async () => {
      await saveCharacterLevelOverride(levelInput.value);
    });
    sortSelect.addEventListener('change', () => {
      state.equipmentSort = sortSelect.value;
      state.equipmentManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    });
    viewSelect.addEventListener('change', () => {
      state.editView = viewSelect.value;
      saveViewModes();
      state.equipmentManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    });

    container.appendChild(renderEquipmentFilterControls(rerenderList, renderCurrentTab));

    if (state.editDraft && !state.editingId) {
      container.appendChild(renderEditForm(state.editDraft, false));
    }

    container.appendChild(renderEquipmentLinkSection());
    container.appendChild(renderBulkAddSection());
    container.appendChild(list);
    rerenderList();
  }

function renderEquipmentLinkSection() {
    const details = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    const groups = collectLinkGroups(state.equipment);
    details.appendChild(createElement('summary', '', '現在装備・リンク装備'));
    details.appendChild(createElement('div', 'ytar2e-card-meta', 'リンクアイテムは装備DB側のタグです。現在装備中の装備名から条件を判定し、リンク効果メモを備考欄へ転記します。'));

    const currentMatches = matchEquippedEquipmentFromSheet(document);
    const currentEquipment = currentMatches.equipment;
    const hasAmbiguousCurrentEquipment = currentMatches.ambiguous.length > 0;
    const currentActions = createElement('div', 'ytar2e-actions');
    const currentButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '現在装備のリンク効果を備考へ転記');
    currentButton.type = 'button';
    currentButton.disabled = groups.length === 0 || hasAmbiguousCurrentEquipment;
    currentButton.addEventListener('click', () => {
      const equipped = readEquippedEquipmentFromSheet(document);
      if (!appendLinkSummaryToSheetWithUndo(equipped)) {
        showToast('有効なリンク効果、または転記先が見つかりませんでした');
      }
    });
    currentActions.appendChild(currentButton);
    const currentPurchaseTotal = currentEquipment.reduce((sum, item) => sum + Math.max(0, Math.abs(toInteger(item.price))), 0);
    const purchaseCurrentButton = createElement('button', 'ytar2e-button', '現在装備を収支へ購入反映');
    purchaseCurrentButton.type = 'button';
    purchaseCurrentButton.disabled = currentPurchaseTotal <= 0 || hasAmbiguousCurrentEquipment;
    purchaseCurrentButton.title = purchaseCurrentButton.disabled ? '価格がある現在装備が見つかりません' : `合計${currentPurchaseTotal}Gを支出として収支履歴へ追加`;
    purchaseCurrentButton.addEventListener('click', () => {
      const result = appendEquippedEquipmentPurchasesToCashbookWithUndo(document, window);
      if (result.count <= 0 && result.alreadyRecorded) {
        showToast('現在装備の購入はすでに収支へ反映されています');
      } else if (result.count <= 0) {
        showToast('価格がある現在装備が見つかりませんでした');
      }
    });
    currentActions.appendChild(purchaseCurrentButton);
    const currentLabel = hasAmbiguousCurrentEquipment
      ? `現在装備照合: 同名装備が複数あるため、${currentMatches.ambiguous.map(entry => `${slotLabel(entry.slot)}:${entry.name}`).join('、')} は収支・リンク効果の対象外です。DB側で同名を整理してください。`
      : currentEquipment.length > 0
      ? `現在装備照合: ${currentEquipment.map(item => item.name).join('、')}${currentPurchaseTotal > 0 ? ` / 購入合計 ${currentPurchaseTotal}G` : ''}`
      : '現在装備照合: DB内の装備名と一致する装備がありません';
    details.appendChild(createElement('div', 'ytar2e-card-meta', currentLabel));
    details.appendChild(currentActions);

    if (groups.length === 0) {
      details.appendChild(createElement('div', 'ytar2e-empty', 'リンクタグ付き装備がありません'));
      return details;
    }

    const list = createElement('div', 'ytar2e-list ytar2e-list-compact');
    for (const group of groups) {
      const card = createElement('div', 'ytar2e-card ytar2e-card-compact');
      card.appendChild(createElement('h3', 'ytar2e-card-title', `リンク: ${group.tag}`));
      const threshold = group.threshold > 0 ? `${group.count}/${group.threshold}` : `${group.count}件`;
      card.appendChild(createElement('div', 'ytar2e-card-meta', `${threshold} / ${group.items.map(item => item.name).join('、')}`));
      if (normalizeText(group.effect)) {
        card.appendChild(createElement('div', 'ytar2e-card-note', group.effect));
      }
      const actions = createElement('div', 'ytar2e-actions');
      const button = createElement('button', 'ytar2e-button', 'このリンク効果を備考へ転記');
      button.type = 'button';
      button.disabled = activeLinkEffectsForItems(group.items).length === 0;
      button.addEventListener('click', () => {
        if (!appendLinkSummaryToSheetWithUndo(group.items)) {
          showToast('有効なリンク効果、または転記先が見つかりませんでした');
        }
      });
      actions.appendChild(button);
      card.appendChild(actions);
      list.appendChild(card);
    }
    details.appendChild(list);
    return details;
  }

function parseBulkEquipmentSlots(value, usage, type) {
    const text = normalizeText(value);
    const tokens = text ? text.split(/[,\s/／、・]+/).filter(Boolean) : [];
    const aliases = new Map([
      ['HandR', 'HandR'],
      ['右手', 'HandR'],
      ['右', 'HandR'],
      ['HandL', 'HandL'],
      ['左手', 'HandL'],
      ['左', 'HandL'],
      ['右手左手', 'HandEither'],
      ['右手左手両方', 'HandEither'],
      ['右手/左手', 'HandEither'],
      ['右手／左手', 'HandEither'],
      ['HandEither', 'HandEither'],
      ['Head', 'Head'],
      ['頭部', 'Head'],
      ['頭', 'Head'],
      ['Body', 'Body'],
      ['胴部', 'Body'],
      ['胴', 'Body'],
      ['全身', 'Body'],
      ['Sub', 'Sub'],
      ['補助防具', 'Sub'],
      ['補助', 'Sub'],
      ['Other', 'Other'],
      ['装身具', 'Other'],
      ['装身', 'Other']
    ]);
    const slots = [];
    const addSlot = slot => {
      if (slot === 'HandEither') {
        addSlot('HandR');
        addSlot('HandL');
        return;
      }
      if (SLOT_DEFS[slot] && !slots.includes(slot)) slots.push(slot);
    };
    for (const token of tokens) {
      if (!aliases.has(token) && !SLOT_DEFS[token]) throw new Error(`対応スロットを判別できません: ${token}`);
      addSlot(aliases.get(token) || token);
    }
    if (slots.length > 0) return slots;

    const normalizedUsage = normalizeText(usage);
    const normalizedType = normalizeText(type);
    if (normalizedUsage === '頭部') return ['Head'];
    if (normalizedUsage === '胴部' || normalizedUsage === '全身') return ['Body'];
    if (normalizedUsage === '補助防具') return ['Sub'];
    if (normalizedUsage === '装身具' || normalizedType === '装身具') return ['Other'];
    return ['HandR', 'HandL'];
  }

function renderBulkAddSection() {
    const details = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    const summary = createElement('summary', '', 'まとめて追加');
    details.appendChild(summary);
    const help = createElement('div', 'ytar2e-card-meta', '表に入力した装備を既存DBへ追加します。スロットは「右手/左手」「頭部」「胴部」などで入力できます。');
    details.appendChild(help);

    ensureDatalist('ytar2e-list-equipment-bulk-slots', ['右手/左手', '右手', '左手', '頭部', '胴部', '補助防具', '装身具']);
    ensureDatalist('ytar2e-list-equipment-bulk-range', RANGES);
    ensureDatalist('ytar2e-list-equipment-bulk-type', TYPE_OPTIONS);
    ensureDatalist('ytar2e-list-equipment-bulk-region', EQUIPMENT_REGIONS.filter(Boolean));
    ensureDatalist('ytar2e-list-equipment-bulk-usage', USAGE_OPTIONS);

    const columns = 'minmax(170px, 1.35fr) minmax(116px, 0.9fr) minmax(76px, 0.55fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(70px, 0.5fr) minmax(92px, 0.7fr) minmax(102px, 0.8fr) minmax(116px, 0.9fr) minmax(168px, 1.25fr) minmax(116px, 0.9fr) minmax(92px, 0.7fr) minmax(130px, 1fr) minmax(240px, 1.75fr) minmax(130px, 1fr) minmax(80px, 0.6fr) minmax(190px, 1.4fr) 34px';
    const minWidth = '2440px';
    const sheet = createElement('div', 'ytar2e-sheet-add');
    sheet.appendChild(createBulkSheetHeader(['名称', 'スロット', '装備Lv', '重量', '命中', '攻撃', '回避', '物防', '魔防', '行動', '移動', '価格', '射程', '種別', '地域', '装備部位', 'マジックアイテム', 'クラス制限', '説明・効果', 'リンク名', 'リンク数', 'リンク効果', ''], columns, minWidth));
    const rowsHost = createElement('div', 'ytar2e-sheet-body');
    const rows = [];
    const fieldOrder = ['name', 'slots', 'equipLevel', 'weight', 'acc', 'atk', 'eva', 'def', 'mdef', 'ini', 'move', 'price', 'range', 'type', 'region', 'usage', 'magicItem', 'classRestriction', 'description', 'linkTag', 'linkThreshold', 'linkEffect'];

    const addSheetRow = () => {
      const row = createElement('div', 'ytar2e-sheet-row');
      applyBulkSheetLayout(row, columns, minWidth);
      const controls = { row, fields: {} };
      controls.fields.name = createBulkSheetInput('name', '装備名');
      controls.fields.slots = createBulkSheetInput('slots', '右手/左手', 'ytar2e-list-equipment-bulk-slots');
      controls.fields.equipLevel = createBulkSheetInput('equipLevel', '1', null, 'numeric');
      controls.fields.weight = createBulkSheetInput('weight', '0', null, 'numeric');
      controls.fields.acc = createBulkSheetInput('acc', '0', null, 'numeric');
      controls.fields.atk = createBulkSheetInput('atk', '0', null, 'numeric');
      controls.fields.eva = createBulkSheetInput('eva', '0', null, 'numeric');
      controls.fields.def = createBulkSheetInput('def', '0', null, 'numeric');
      controls.fields.mdef = createBulkSheetInput('mdef', '0', null, 'numeric');
      controls.fields.ini = createBulkSheetInput('ini', '0', null, 'numeric');
      controls.fields.move = createBulkSheetInput('move', '0', null, 'numeric');
      controls.fields.price = createBulkSheetInput('price', '0', null, 'numeric');
      controls.fields.range = createBulkSheetInput('range', '至近', 'ytar2e-list-equipment-bulk-range');
      controls.fields.type = createBulkSheetInput('type', '長剣', 'ytar2e-list-equipment-bulk-type');
      controls.fields.region = createBulkSheetInput('region', '地域', 'ytar2e-list-equipment-bulk-region');
      controls.fields.usage = createBulkSheetInput('usage', '片', 'ytar2e-list-equipment-bulk-usage');
      controls.fields.magicItem = createBulkSheetCheckbox('magicItem');
      controls.fields.classRestriction = createBulkSheetInput('classRestriction', 'ウォーリア');
      controls.fields.description = createBulkSheetInput('description', '説明・効果');
      controls.fields.linkTag = createBulkSheetInput('linkTag', 'リンク名');
      controls.fields.linkThreshold = createBulkSheetInput('linkThreshold', '0', null, 'numeric');
      controls.fields.linkEffect = createBulkSheetInput('linkEffect', 'リンク効果');
      fieldOrder.forEach(name => appendBulkSheetCell(row, controls.fields[name]));
      attachBulkSheetPasteToFields(controls, fieldOrder, rows, addSheetRow);
      appendBulkSheetCell(row, createBulkSheetRemoveButton(rows, controls, row, addSheetRow));
      rows.push(controls);
      rowsHost.appendChild(row);
    };

    for (let index = 0; index < bulkInitialRowCount('equipment'); index += 1) addSheetRow();
    sheet.appendChild(rowsHost);
    details.appendChild(sheet);

    const sheetActions = createElement('div', 'ytar2e-actions');
    const addRowButton = createElement('button', 'ytar2e-button', '行追加');
    addRowButton.type = 'button';
    addRowButton.addEventListener('click', () => addSheetRow());
    const addFromSheetButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '表から追加');
    addFromSheetButton.type = 'button';
    addFromSheetButton.addEventListener('click', event => runDocumentAction('equipment', event.currentTarget, async () => {
      const equipment = [];
      for (const controls of rows) {
        const fields = controls.fields;
        if (!rowHasBulkInput(fields, ['slots', 'name', 'equipLevel', 'weight', 'acc', 'atk', 'eva', 'def', 'mdef', 'ini', 'move', 'price', 'range', 'type', 'region', 'usage', 'magicItem', 'classRestriction', 'description', 'linkTag', 'linkThreshold', 'linkEffect'])) continue;
        equipment.push({
          name: fields.name.value,
          slots: parseBulkEquipmentSlots(fields.slots.value, fields.usage.value, fields.type.value),
          region: fields.region.value,
          equipLevel: fields.equipLevel.value,
          weight: fields.weight.value,
          acc: fields.acc.value,
          atk: fields.atk.value,
          eva: fields.eva.value,
          def: fields.def.value,
          mdef: fields.mdef.value,
          ini: fields.ini.value,
          move: fields.move.value,
          price: fields.price.value,
          range: fields.range.value,
          type: fields.type.value,
          usage: fields.usage.value,
          magicItem: fields.magicItem.querySelector('input').checked,
          classRestriction: fields.classRestriction.value,
          note: fields.description.value,
          effectMemo: '',
          link: {
            tag: fields.linkTag.value,
            threshold: fields.linkThreshold.value,
            effect: fields.linkEffect.value
          }
        });
      }
      if (equipment.length === 0) {
        showToast('追加する行を入力してください');
        return;
      }
      try {
        const result = await appendEquipmentFromDocument({ schemaVersion: CURRENT_SCHEMA_VERSION, equipment }, '表形式まとめ追加');
        rows.splice(0, rows.length);
        clearElement(rowsHost);
        for (let index = 0; index < 6; index += 1) addSheetRow();
        showToast(`${result.count}件追加しました`);
        renderCurrentTab({ resetBulk: 'equipment' });
      } catch (error) {
        showToast(`追加できませんでした: ${formatUserError(error)}`);
      }
    }));
    sheetActions.appendChild(addRowButton);
    sheetActions.appendChild(addFromSheetButton);
    details.appendChild(sheetActions);

    details.appendChild(createJsonPasteDetails(
      '外部で作った装備データを既存DBへ追加するときに使います。',
      '[{"name":"装備名","slots":["HandR","HandL"],"price":100}]',
      async textarea => {
        try {
          const result = await appendEquipmentFromDocument(textarea.value, '貼り付けJSON');
          textarea.value = '';
          showToast(`${result.count}件追加しました`);
        renderCurrentTab({ resetBulk: 'equipment' });
        } catch (error) {
          showToast(`追加できませんでした: ${formatUserError(error)}`);
        }
      }
    ));
    return details;
  }

function renderEditForm(item, embedded) {
    const form = createElement('form', embedded ? 'ytar2e-inline-form' : 'ytar2e-card');
    bindEditDraft(form, item);
    form.addEventListener('submit', event => {
      event.preventDefault();
      runDocumentAction('equipment', form.querySelector('[type="submit"]'), () => saveEditForm(form));
    });

    form.appendChild(createElement('h3', 'ytar2e-card-title', state.editingId ? '装備を編集' : '装備を追加'));

    const presetSection = createElement('div', 'ytar2e-grid ytar2e-section');
    appendInputPresetApplyControl(presetSection, 'プリセット適用', 'equipment-form-preset', EQUIPMENT_INPUT_PRESETS, preset => {
      applyEquipmentInputPresetToForm(form, preset);
    });
    form.appendChild(presetSection);

    const nameSection = createElement('div', 'ytar2e-section');
    const nameInput = appendLabeledInput(nameSection, '名前 *', 'name', 'text', item.name);
    nameInput.required = true;
    nameInput.addEventListener('invalid', () => nameInput.setCustomValidity('名前を入力してください'));
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
    form.appendChild(nameSection);

    const slotsSection = createElement('div', 'ytar2e-section');
    slotsSection.appendChild(createElement('div', 'ytar2e-label', '対応スロット'));
    const checks = createElement('div', 'ytar2e-checks');
    const selectedSlots = item.slots.filter(slot => SLOT_DEFS[slot]);
    if (selectedSlots.length === 0) selectedSlots.push('HandR');
    for (const slot of SLOT_ORDER) {
      const label = createElement('label', 'ytar2e-check');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.name = 'slots';
      checkbox.value = slot;
      checkbox.checked = selectedSlots.includes(slot);
      checkbox.addEventListener('change', () => normalizeSlotChecks(checks, checkbox));
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(slotLabel(slot)));
      checks.appendChild(label);
    }
    slotsSection.appendChild(checks);
    form.appendChild(slotsSection);

    const numeric = createElement('div', 'ytar2e-number-grid ytar2e-section');
    const labels = {
      equipLevel: '装備Lv',
      weight: '重量',
      acc: '命中',
      atk: '攻撃',
      eva: '回避',
      def: '物防',
      mdef: '魔防',
      ini: '行動',
      move: '移動',
      price: '価格'
    };
    for (const key of [EQUIPMENT_LEVEL_FIELD, ...NUMERIC_FIELDS]) {
      appendLabeledInput(numeric, labels[key], key, 'number', item[key]);
    }
    form.appendChild(numeric);

    const details = createElement('div', 'ytar2e-grid ytar2e-section');
    appendLabeledDatalistInput(details, '射程', 'range', RANGES, item.range, '例: 至近、武器、視界');
    appendLabeledDatalistInput(details, '種別', 'type', TYPE_OPTIONS, item.type, '例: 長剣、防具');
    appendLabeledDatalistInput(details, '地域', 'region', EQUIPMENT_REGIONS.filter(Boolean), item.region, '例: エリンディル大陸西方');
    appendLabeledDatalistInput(details, '装備部位', 'usage', USAGE_OPTIONS, item.usage, '例: 片、両、胴部');
    appendLabeledInput(details, 'クラス制限', 'classRestriction', 'text', item.classRestriction, '例: ウォーリア、アコライト');
    const magicLabel = createElement('label', 'ytar2e-check ytar2e-form-check');
    const magicInput = document.createElement('input');
    magicInput.type = 'checkbox';
    magicInput.name = 'magicItem';
    magicInput.checked = normalizeBoolean(item.magicItem);
    magicLabel.appendChild(magicInput);
    magicLabel.appendChild(document.createTextNode('マジックアイテム'));
    details.appendChild(magicLabel);
    form.appendChild(details);

    const noteSection = createElement('div', 'ytar2e-section');
    appendLabeledTextarea(noteSection, '説明・効果', 'description', equipmentDescription(item));
    form.appendChild(noteSection);

    const link = linkInfo(item);
    const linkDetails = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    linkDetails.dataset.ytar2eLinkFields = 'equipment';
    linkDetails.appendChild(createElement('summary', '', 'リンク装備'));
    const linkGrid = createElement('div', 'ytar2e-grid ytar2e-section');
    appendLabeledInput(linkGrid, 'リンク名', 'linkTag', 'text', link.tag, '例: サンプルリンク装備');
    appendLabeledInput(linkGrid, 'リンク必要数', 'linkThreshold', 'number', link.threshold, '0なら判定しない');
    linkDetails.appendChild(linkGrid);

    const linkEffectSection = createElement('div', 'ytar2e-section');
    appendLabeledTextarea(linkEffectSection, 'リンク効果メモ', 'linkEffect', link.effect);
    linkDetails.appendChild(linkEffectSection);
    form.appendChild(linkDetails);

    const actions = createElement('div', 'ytar2e-actions');
    const saveButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '保存');
    saveButton.type = 'submit';
    actions.appendChild(saveButton);
    const cancelButton = createElement('button', 'ytar2e-button', 'キャンセル');
    cancelButton.type = 'button';
    cancelButton.addEventListener('click', () => {
      state.editingId = '';
      state.editDraft = null;
      renderCurrentTab();
    });
    actions.appendChild(cancelButton);
    form.appendChild(actions);

    return form;
  }

function normalizeSlotChecks(container, changedInput) {
    const inputs = Array.from(container.querySelectorAll('[name="slots"]'));
    const handSlots = new Set(['HandR', 'HandL']);
    if (changedInput.checked && handSlots.has(changedInput.value)) {
      for (const input of inputs) {
        if (!handSlots.has(input.value)) input.checked = false;
      }
    } else if (changedInput.checked) {
      for (const input of inputs) {
        if (input !== changedInput) input.checked = false;
      }
    }

    if (!inputs.some(input => input.checked)) {
      changedInput.checked = true;
    }
  }

async function saveEditForm(form) {
    const existing = state.equipment.find(item => item.id === state.editingId);
    const timestamp = nowIso();
    const raw = {
      id: state.editingId || generateId(),
      createdAt: existing && isValidIsoTimestamp(existing.createdAt) ? existing.createdAt : timestamp,
      updatedAt: timestamp,
      name: form.elements.name.value,
      slots: Array.from(form.querySelectorAll('[name="slots"]:checked')).map(input => input.value),
      region: form.elements.region.value,
      equipLevel: form.elements.equipLevel.value,
      weight: form.elements.weight.value,
      acc: form.elements.acc.value,
      atk: form.elements.atk.value,
      eva: form.elements.eva.value,
      def: form.elements.def.value,
      mdef: form.elements.mdef.value,
      ini: form.elements.ini.value,
      move: form.elements.move.value,
      price: form.elements.price.value,
      range: form.elements.range.value,
      type: form.elements.type.value,
      usage: form.elements.usage.value,
      magicItem: Boolean(form.elements.magicItem && form.elements.magicItem.checked),
      classRestriction: form.elements.classRestriction.value,
      note: form.elements.description.value,
      effectMemo: '',
      link: {
        tag: form.elements.linkTag.value,
        threshold: form.elements.linkThreshold.value,
        effect: form.elements.linkEffect.value
      }
    };

    const normalized = normalizeDocument({ schemaVersion: CURRENT_SCHEMA_VERSION, equipment: [raw] }).document.equipment[0];
    if (!normalizeText(normalized.name)) {
      showToast('名前を入力してください');
      return;
    }

    const existingIndex = state.equipment.findIndex(item => item.id === state.editingId);
    if (existingIndex >= 0) {
      state.equipment.splice(existingIndex, 1, normalized);
    } else {
      state.equipment.push(normalized);
    }
    state.editingId = '';
    state.editDraft = null;
    state.dirty = true;
    renderCurrentTab();
    if (!await persistOrWarn()) return;
    showToast('保存しました');
  }
