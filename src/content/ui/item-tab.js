'use strict';


function renderItemEditTab() {
    const container = state.els.content;
    clearElement(container);
    renderRuntimeWarnings(container);

    const searchPanel = createElement('div', 'ytar2e-search-panel ytar2e-section');
    const searchHeader = createElement('div', 'ytar2e-search-header');
    const count = createElement('div', 'ytar2e-result-summary');
    count.setAttribute('aria-live', 'polite');
    const { searchWrap, searchInput } = createSearchField('アイテムを検索（名前・種別・効果・収納メモ）', state.itemSearchQuery);
    searchHeader.appendChild(searchWrap);
    searchPanel.appendChild(searchHeader);
    const quickChips = createElement('div', 'ytar2e-quick-chips');
    searchPanel.appendChild(quickChips);
    const toolbar = createElement('div', 'ytar2e-toolbar-secondary');
    const sortSelect = createSelectFromOptions(ITEM_SORT_OPTIONS, state.itemSort, 'sort');
    const viewSelect = createViewSelect(state.itemEditView);
    toolbar.appendChild(count);
    toolbar.appendChild(createCompactControl('並び順', sortSelect, 'ytar2e-control-sort'));
    toolbar.appendChild(createCompactControl('表示', viewSelect, 'ytar2e-control-view'));
    searchPanel.appendChild(toolbar);

    const addRow = createElement('div', 'ytar2e-toolbar-add');
    const addGroup = createElement('div', 'ytar2e-add-group');
    const addButton = setButtonContent(createElement('button', 'ytar2e-button ytar2e-button-primary ytar2e-add-button'), 'plus', '追加');
    addButton.type = 'button';
    addButton.title = 'アイテムをDBへ追加';
    addButton.addEventListener('click', () => {
      if (hasChangedEditDraft('item') && !window.confirm('編集中の下書きを破棄して追加を始めますか？')) return;
      state.itemEditingId = '';
      state.itemEditDraft = createBlankInventoryItem();
      renderCurrentTab();
    });
    addGroup.appendChild(addButton);
    addRow.appendChild(addGroup);
    searchPanel.appendChild(addRow);
    container.appendChild(searchPanel);

    const chipHost = createElement('div', 'ytar2e-section');
    container.appendChild(chipHost);

    const list = createElement('div');
    const rerenderList = () => {
      state.filterKeys ||= {};
      const filterKey = JSON.stringify([state.itemSearchQuery, state.itemFilters, state.itemSort, state.searchSlot]);
      if (state.filterKeys.item !== filterKey) state.itemManageLimit = RESULT_PAGE_SIZE;
      state.filterKeys.item = filterKey;
      const reset = container.querySelector('.ytar2e-filter-reset');
      if (reset) reset.disabled = !state.itemSearchQuery && !activeItemConditionCount();
      clearElement(chipHost);
      renderItemFilterChips(chipHost, renderCurrentTab);
      renderQuickChips(quickChips, 'item', renderCurrentTab);
      const results = filterInventoryForManage(state.items);
      count.textContent = resultSummaryText(results.length, state.itemManageLimit, state.items.length);
      count.title = resultSummaryTitle(results.length, state.itemManageLimit, state.items.length);
      clearElement(list);
      list.className = 'ytar2e-list ytar2e-section';
      list.classList.add(`ytar2e-list-${state.itemEditView}`);
      for (const item of results.slice(0, state.itemManageLimit)) {
        const card = createInventoryItemCard(item, state.itemEditView);
        card.classList.toggle('ytar2e-selected', item.id === state.itemEditingId);
        appendCardFavorite(card, createFavoriteButton('item', item, rerenderList));
        const { tools, primary } = createCardActions(card);

        const applyButton = setButtonContent(createElement('button', 'ytar2e-button ytar2e-button-primary'), 'plus', '所持品へ追加');
        applyButton.type = 'button';
        applyButton.addEventListener('click', () => {
          if (performSheetActionWithUndo('所持品へ追加しました', () => applyInventoryItemToSheet(item))) {

          } else {
            showToast('所持品欄が見つかりませんでした');
          }
        });

        const cashbookButton = setButtonContent(createElement('button', 'ytar2e-button'), 'coin', '収支へ購入反映');
        cashbookButton.type = 'button';
        cashbookButton.disabled = !isNumericInventoryValue(item.price) || inventoryNumberValue(item.price) <= 0;
        cashbookButton.title = cashbookButton.disabled ? '価格が数値でないため反映できません' : `${inventoryNumberValue(item.price)}Gを支出として収支履歴へ追加`;
        cashbookButton.addEventListener('click', () => {
          if (performSheetActionWithUndo('購入を収支へ反映しました', () => appendInventoryItemPurchaseToCashbook(item))) {

          } else {
            showToast('収支履歴欄が見つからないか、価格が0です');
          }
        });
        primary.appendChild(cashbookButton);
        primary.appendChild(applyButton);

        const editButton = createIconButton('edit', '編集');
        editButton.addEventListener('click', () => {
          if (hasChangedEditDraft('item') && !window.confirm('編集中の下書きを破棄して別の編集を始めますか？')) return;
          state.itemEditingId = item.id;
          state.itemEditDraft = clone(item);
          renderCurrentTab();
        });
        tools.appendChild(editButton);

        const duplicateButton = createIconButton('copy', '複製');
        duplicateButton.addEventListener('click', event => runDocumentAction('item', event.currentTarget, async () => {
          const copy = cloneForDuplicate(item);
          copy.name = `${copy.name || 'アイテム'} コピー`;
          state.items.push(copy);
          state.itemDirty = true;
          if (!await persistOrWarn('item')) return;
          showToast('複製しました');
          renderCurrentTab();
        }));
        tools.appendChild(duplicateButton);

        const deleteButton = createIconButton('trash', '削除', 'ytar2e-button-danger');
        deleteButton.addEventListener('click', event => runDocumentAction('item', event.currentTarget, async () => {
          const deleted = clone(item);
          const deletedIndex = state.items.findIndex(entry => entry.id === item.id);
          const wasFavorite = isFavorite('item', item.id);
          state.items = state.items.filter(entry => entry.id !== item.id);
          removeFavorite('item', item.id);
          await persistFavorites();
          if (state.itemEditingId === item.id) {
            state.itemEditingId = '';
            state.itemEditDraft = null;
          }
          state.itemDirty = true;
          if (!await persistOrWarn('item')) return;
          showUndoToast('削除しました', () => runDocumentAction('item', null, async () => {
            const insertAt = deletedIndex >= 0 ? Math.min(deletedIndex, state.items.length) : state.items.length;
            state.items.splice(insertAt, 0, deleted);
            if (wasFavorite) setFavorite('item', deleted.id, true);
            await persistFavorites();
            state.itemDirty = true;
            if (!await persistOrWarn('item')) return;
            showToast('元に戻しました');
            renderCurrentTab();
          }));
          renderCurrentTab();
        }));
        tools.appendChild(deleteButton);
        if (state.itemEditingId === item.id && state.itemEditDraft) {
          card.appendChild(renderItemEditForm(state.itemEditDraft, true));
        }
        list.appendChild(card);
      }
      appendShowMoreButton(list, results.length, state.itemManageLimit, () => {
        state.itemManageLimit += RESULT_PAGE_SIZE;
        rerenderList();
      });
      if (results.length === 0) {
        list.appendChild(createElement('div', 'ytar2e-empty', state.items.length === 0 ? 'アイテムデータがありません' : '条件に合うアイテムがありません'));
      }
    };

    const debouncedItemSearch = debounce(() => {
      if (!searchInput.isConnected) return;
      searchInput.dataset.searchPending = 'false';
      state.itemSearchQuery = searchInput.value;
      state.itemManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    }, SEARCH_RENDER_DELAY);
    const updateSearch = () => { state.itemSearchQuery = searchInput.value; state.itemManageLimit = RESULT_PAGE_SIZE; searchInput.dataset.searchPending = 'true'; debouncedItemSearch(); };
    searchInput.addEventListener('input', event => { if (!event.isComposing) updateSearch(); });
    searchInput.addEventListener('compositionend', updateSearch);
    sortSelect.addEventListener('change', () => {
      state.itemSort = sortSelect.value;
      state.itemManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    });
    viewSelect.addEventListener('change', () => {
      state.itemEditView = viewSelect.value;
      saveViewModes();
      state.itemManageLimit = RESULT_PAGE_SIZE;
      rerenderList();
    });

    container.appendChild(renderItemFilterControls(rerenderList, renderCurrentTab));

    if (state.itemEditDraft && !state.itemEditingId) {
      container.appendChild(renderItemEditForm(state.itemEditDraft, false));
    }

    container.appendChild(renderItemPresetSection());
    container.appendChild(renderOwnedItemsEditorSection());
    container.appendChild(renderItemBulkAddSection());
    container.appendChild(list);
    rerenderList();
  }

function renderItemPresetSection() {
    const details = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    const summary = createElement('summary', '', '所持品プリセット');
    details.appendChild(summary);
    details.appendChild(createElement('div', 'ytar2e-card-meta', 'よく使う所持品セットをまとめてシートへ転記します。リンクアイテムは装備側の「リンク装備」で扱います。'));

    const form = createElement('form', 'ytar2e-preset-form');
    const name = createElement('input', 'ytar2e-input');
    name.name = 'presetName';
    name.placeholder = 'プリセット名';
    const refs = createElement('textarea', 'ytar2e-textarea');
    refs.name = 'presetRefs';
    refs.placeholder = 'アイテム名またはIDを改行区切りで入力';
    refs.rows = 2;
    const note = createElement('textarea', 'ytar2e-textarea');
    note.name = 'presetNote';
    note.placeholder = 'メモ';
    note.rows = 2;
    const savePreset = createElement('button', 'ytar2e-button ytar2e-button-primary', 'プリセット保存');
    savePreset.type = 'submit';
    form.appendChild(name);
    form.appendChild(refs);
    form.appendChild(note);
    form.appendChild(savePreset);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const preset = normalizeItemPreset({
        name: name.value,
        itemNames: refs.value,
        note: note.value
      }, state.itemPresets.length, []);
      if (!normalizeText(preset.name)) {
        showToast('プリセット名を入力してください');
        return;
      }
      if (preset.itemIds.length === 0 && preset.itemNames.length === 0) {
        showToast('アイテム名またはIDを入力してください');
        return;
      }
      state.itemPresets.push(preset);
      state.itemPresets = resolvePresetReferences(state.itemPresets, state.items);
      state.itemDirty = true;
      if (!await persistOrWarn('item')) return;
      showToast('プリセットを保存しました');
      renderCurrentTab();
    });
    details.appendChild(form);

    const presets = state.itemPresets;
    if (presets.length === 0) {
      details.appendChild(createElement('div', 'ytar2e-empty', '所持品プリセットがありません'));
      return details;
    }

    const list = createElement('div', 'ytar2e-list ytar2e-list-compact');
    for (const preset of presets) {
      const items = resolvePresetItems(preset, state.items);
      const card = createElement('div', 'ytar2e-card ytar2e-card-compact');
      card.appendChild(createElement('h3', 'ytar2e-card-title', preset.name || '(プリセット名未設定)'));
      const names = items.map(item => item.name).filter(Boolean);
      const missing = normalizePresetRefs(preset.itemIds).filter(id => !state.items.some(item => item.id === id)).length + normalizePresetRefs(preset.itemNames).filter(name => !state.items.some(item => normalizeText(item.name) === name)).length;
      if (missing) card.appendChild(createElement('div', 'ytar2e-card-meta', `${missing}件が見つかりません`));
      card.appendChild(createElement('div', 'ytar2e-card-meta', `${items.length}件${names.length > 0 ? ` / ${names.join('、')}` : ''}`));
      if (normalizeText(preset.note)) {
        card.appendChild(createElement('div', 'ytar2e-card-note', preset.note));
      }
      const actions = createElement('div', 'ytar2e-actions');
      const apply = createElement('button', 'ytar2e-button ytar2e-button-primary', '所持品へまとめて追加');
      apply.type = 'button';
      apply.disabled = items.length === 0;
      apply.addEventListener('click', () => {
        const count = performSheetActionWithUndo('所持品セットを追加しました', () => applyInventoryItemsToSheet(items));
        showToast(count > 0 ? `${count}件を所持品へ追加しました` : '所持品欄が見つかりませんでした');
      });
      actions.appendChild(apply);

      const purchase = createElement('button', 'ytar2e-button', '収支へまとめて反映');
      purchase.type = 'button';
      purchase.disabled = items.every(item => !isNumericInventoryValue(item.price) || inventoryNumberValue(item.price) <= 0);
      purchase.addEventListener('click', () => {
        const count = performSheetActionWithUndo('購入をまとめて収支へ反映しました', () => {
          let count = 0;
          for (const item of items) if (appendInventoryItemPurchaseToCashbook(item)) count += 1;
          return count;
        });
        showToast(count > 0 ? `${count}件の購入を収支へ反映しました` : '反映できる価格がありません');
      });
      actions.appendChild(purchase);

      const remove = createElement('button', 'ytar2e-button ytar2e-button-danger', '削除');
      remove.type = 'button';
      remove.addEventListener('click', event => runDocumentAction('item', event.currentTarget, async () => {
        const deleted = clone(preset);
        const deletedIndex = state.itemPresets.findIndex(entry => entry.id === preset.id);
        state.itemPresets = state.itemPresets.filter(entry => entry.id !== preset.id);
        state.itemDirty = true;
        if (!await persistOrWarn('item')) return;
        showUndoToast('プリセットを削除しました', async () => {
          const insertAt = deletedIndex >= 0 ? Math.min(deletedIndex, state.itemPresets.length) : state.itemPresets.length;
          state.itemPresets.splice(insertAt, 0, deleted);
          state.itemDirty = true;
          if (!await persistOrWarn('item')) return;
          showToast('元に戻しました');
          renderCurrentTab();
        });
        renderCurrentTab();
      }));
      actions.appendChild(remove);
      card.appendChild(actions);
      list.appendChild(card);
    }
    details.appendChild(list);
    return details;
  }

function renderOwnedItemsEditorSection() {
    const details = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    details.open = state.ownedItemEditorLoaded;
    const summary = createElement('summary', '', '現在所持品エディタ（サンプル）');
    details.appendChild(summary);
    const help = createElement('div', 'ytar2e-card-meta', 'ゆとシートの所持品構文、またはキャラクター保管所の所持品テーブルを読み込んで行単位で編集します。');
    details.appendChild(help);

    if (state.ownedItemEditorMessage) {
      details.appendChild(createElement('div', 'ytar2e-status', state.ownedItemEditorMessage));
    }

    const actionsTop = createElement('div', 'ytar2e-actions');
    const loadButton = createElement('button', 'ytar2e-button ytar2e-button-primary', 'シートから読み込み');
    loadButton.type = 'button';
    loadButton.addEventListener('click', () => {
      state.ownedItemRows = readOwnedItemsFromSheet(document);
      state.ownedItemsSnapshot = ownedItemsSignature(readOwnedItemsFromSheet(document));
      if (state.ownedItemRows.length === 0) {
        state.ownedItemRows = [createOwnedItemRow()];
      }
      state.ownedItemEditorLoaded = true;
      state.ownedItemEditorMessage = `${state.ownedItemRows.length}行読み込みました`;
      renderCurrentTab();
    });
    actionsTop.appendChild(loadButton);

    const addRowButton = createElement('button', 'ytar2e-button', '行追加');
    addRowButton.type = 'button';
    addRowButton.addEventListener('click', () => {
      if (!state.ownedItemEditorLoaded) {
        state.ownedItemRows = readOwnedItemsFromSheet(document);
        state.ownedItemsSnapshot = ownedItemsSignature(state.ownedItemRows);
      }
      state.ownedItemRows.push(createOwnedItemRow());
      state.ownedItemEditorLoaded = true;
      state.ownedItemEditorMessage = '';
      renderCurrentTab();
    });
    actionsTop.appendChild(addRowButton);

    const writeButton = createElement('button', 'ytar2e-button ytar2e-button-primary', 'シートへ反映');
    writeButton.type = 'button';
    writeButton.disabled = !state.ownedItemEditorLoaded;
    writeButton.addEventListener('click', () => {
      if (ownedItemsSignature(readOwnedItemsFromSheet(document)) !== state.ownedItemsSnapshot) {
        showToast('シートの所持品が変更されています。読み込み直してください。');
        return;
      }
      const rows = state.ownedItemRows;
      if (performSheetActionWithUndo('所持品を反映しました', () => writeOwnedItemsToSheet(rows))) {
        state.ownedItemsSnapshot = ownedItemsSignature(readOwnedItemsFromSheet(document));

        state.ownedItemRows = rows.length > 0 ? rows : [createOwnedItemRow()];
        state.ownedItemEditorLoaded = true;
        state.ownedItemEditorMessage = `${rows.length}行をシートへ反映しました`;
        showToast('所持品欄へ反映しました');
      } else {
        state.ownedItemEditorMessage = '所持品欄が見つかりませんでした';
        showToast('所持品欄が見つかりませんでした');
      }
      renderCurrentTab();
    });
    actionsTop.appendChild(writeButton);
    details.appendChild(actionsTop);

    if (!state.ownedItemEditorLoaded) {
      details.appendChild(createElement('div', 'ytar2e-empty', 'シートから読み込むと編集表が表示されます'));
      return details;
    }

    const columns = 'minmax(170px, 1.5fr) minmax(80px, 0.6fr) minmax(92px, 0.7fr) minmax(240px, 1.8fr) minmax(116px, 0.85fr)';
    const minWidth = '720px';
    const table = createElement('div', 'ytar2e-owned-table ytar2e-sheet-add');
    const header = createBulkSheetHeader(['名称', '重量', '価格', 'メモ', '操作'], columns, minWidth);
    header.classList.add('ytar2e-owned-row', 'ytar2e-owned-head');
    table.appendChild(header);

    const rowsHost = createElement('div', 'ytar2e-sheet-body');
    const controlsRows = [];
    const fieldOrder = ['name', 'weight', 'price', 'memo'];
    const addOwnedRowControl = row => {
      const line = createElement('div', 'ytar2e-owned-row ytar2e-sheet-row');
      applyBulkSheetLayout(line, columns, minWidth);
      const controls = { row: line, fields: {} };
      controls.fields.name = createBulkSheetInput('name', 'アイテム名');
      controls.fields.name.value = row.name;
      controls.fields.weight = createBulkSheetInput('weight', '0', null, 'numeric');
      controls.fields.weight.value = row.weight;
      controls.fields.price = createBulkSheetInput('price', '任意', null, 'numeric');
      controls.fields.price.value = row.price;
      if (!isHokanjoSheet()) { controls.fields.price.disabled = true; controls.fields.price.placeholder = 'メモ欄へ'; }
      controls.fields.memo = createBulkSheetInput('memo', '効果・メモ');
      controls.fields.memo.value = row.memo;
      const sync = () => {
        row.name = controls.fields.name.value;
        row.weight = controls.fields.weight.value;
        row.price = controls.fields.price.value;
        row.memo = controls.fields.memo.value;
      };
      fieldOrder.forEach(name => {
        controls.fields[name].addEventListener('input', sync);
        appendBulkSheetCell(line, controls.fields[name]);
      });
      attachBulkSheetPasteToFields(controls, fieldOrder, controlsRows, () => {
        const added = createOwnedItemRow();
        state.ownedItemRows.push(added);
        addOwnedRowControl(added);
      });
      const actions = createElement('div', 'ytar2e-owned-actions');
      const moveUp = createElement('button', 'ytar2e-sheet-move', '↑');
      moveUp.type = 'button';
      moveUp.title = '上へ移動';
      const moveDown = createElement('button', 'ytar2e-sheet-move', '↓');
      moveDown.type = 'button';
      moveDown.title = '下へ移動';
      const remove = createElement('button', 'ytar2e-sheet-remove ytar2e-owned-remove', '×');
      remove.type = 'button';
      remove.title = 'この行を削除';
      const moveRow = direction => {
        sync();
        const index = state.ownedItemRows.indexOf(row);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= state.ownedItemRows.length) return;
        const [entry] = state.ownedItemRows.splice(index, 1);
        state.ownedItemRows.splice(target, 0, entry);
        state.ownedItemEditorMessage = '';
        renderCurrentTab();
      };
      moveUp.disabled = state.ownedItemRows.indexOf(row) === 0;
      moveDown.disabled = state.ownedItemRows.indexOf(row) === state.ownedItemRows.length - 1;
      moveUp.addEventListener('click', () => moveRow(-1));
      moveDown.addEventListener('click', () => moveRow(1));
      remove.addEventListener('click', () => {
        const index = state.ownedItemRows.indexOf(row);
        if (index >= 0) state.ownedItemRows.splice(index, 1);
        if (state.ownedItemRows.length === 0) state.ownedItemRows.push(createOwnedItemRow());
        state.ownedItemEditorMessage = '';
        renderCurrentTab();
      });
      actions.appendChild(moveUp);
      actions.appendChild(moveDown);
      actions.appendChild(remove);
      appendBulkSheetCell(line, actions);
      controlsRows.push(controls);
      rowsHost.appendChild(line);
    };

    state.ownedItemRows.forEach(row => addOwnedRowControl(row));
    table.appendChild(rowsHost);
    details.appendChild(table);
    return details;
  }

function renderItemBulkAddSection() {
    const details = createElement('details', 'ytar2e-bulk-add ytar2e-section');
    const summary = createElement('summary', '', 'まとめて追加');
    details.appendChild(summary);
    const help = createElement('div', 'ytar2e-card-meta', '表に入力した行を既存DBへ追加します。通常アイテム、収納、乗物を混ぜて登録できます。');
    details.appendChild(help);

    ensureDatalist('ytar2e-list-item-bulk-type', INVENTORY_TYPE_OPTIONS);
    ensureDatalist('ytar2e-list-item-bulk-storage-target', INVENTORY_ITEM_TYPE_OPTIONS);
    ensureDatalist('ytar2e-list-mountType', MOUNT_TYPE_OPTIONS);

    const sheet = createElement('div', 'ytar2e-sheet-add');
    const header = createElement('div', 'ytar2e-sheet-row ytar2e-sheet-head');
    ['名称', '区分', '種別', 'Lv', '重量', '価格', '乗物タイプ', '収納タイプ', '収納重量+', '収納対象', '単体重量', '収納数', '効果・解説', '収納メモ', ''].forEach(label => {
      header.appendChild(createElement('div', 'ytar2e-sheet-cell', label));
    });
    sheet.appendChild(header);

    const rowsHost = createElement('div', 'ytar2e-sheet-body');
    const rows = [];

    const appendSheetCell = (row, child) => {
      const cell = createElement('div', 'ytar2e-sheet-cell');
      cell.appendChild(child);
      row.appendChild(cell);
      return cell;
    };
    const createSheetInput = (name, placeholder, listId, inputMode) => {
      const input = createElement('input', 'ytar2e-sheet-input');
      input.name = name;
      input.type = 'text';
      if (placeholder) input.placeholder = placeholder;
      if (listId) input.setAttribute('list', listId);
      if (inputMode) input.inputMode = inputMode;
      return input;
    };
    const createSheetSelect = (name, options, includeBlank = false) => {
      const select = createElement('select', 'ytar2e-sheet-select');
      select.name = name;
      if (includeBlank) select.appendChild(createElement('option'));
      for (const optionDef of options) {
        const optionValue = typeof optionDef === 'object' ? optionDef.value : optionDef;
        const optionLabel = typeof optionDef === 'object' ? optionDef.label : optionDef;
        const option = document.createElement('option');
        option.value = optionValue;
        option.textContent = optionLabel;
        select.appendChild(option);
      }
      return select;
    };
    const fieldOrder = ['name', 'kind', 'type', 'level', 'weight', 'price', 'mountType', 'storageMode', 'storageCapacity', 'storageTargetType', 'storageMaxItemWeight', 'storageMaxCount', 'effect', 'storageNote'];
    const addSheetRow = () => {
      const row = createElement('div', 'ytar2e-sheet-row');
      const controls = { row, fields: {} };
      controls.fields.name = createSheetInput('name', '名前');
      controls.fields.kind = createSheetSelect('kind', INVENTORY_KIND_OPTIONS);
      controls.fields.type = createSheetInput('type', '道具など', 'ytar2e-list-item-bulk-type');
      controls.fields.level = createSheetInput('level', '1', null, 'numeric');
      controls.fields.weight = createSheetInput('weight', '0', null, 'numeric');
      controls.fields.price = createSheetInput('price', '0 / 購入不可', null, 'numeric');
      controls.fields.mountType = createSheetInput('mountType', '個人', 'ytar2e-list-mountType');
      controls.fields.storageMode = createSheetSelect('storageMode', STORAGE_EDIT_MODE_OPTIONS, true);
      controls.fields.storageCapacity = createSheetInput('storageCapacity', '0', null, 'numeric');
      controls.fields.storageTargetType = createSheetInput('storageTargetType', 'ポーション', 'ytar2e-list-item-bulk-storage-target');
      controls.fields.storageMaxItemWeight = createSheetInput('storageMaxItemWeight', '0', null, 'numeric');
      controls.fields.storageMaxCount = createSheetInput('storageMaxCount', '0', null, 'numeric');
      controls.fields.effect = createSheetInput('effect', '効果');
      controls.fields.storageNote = createSheetInput('storageNote', 'メモ');
      fieldOrder.forEach(name => appendSheetCell(row, controls.fields[name]));
      attachBulkSheetPasteToFields(controls, fieldOrder, rows, addSheetRow);
      const remove = createElement('button', 'ytar2e-sheet-remove', '×');
      remove.type = 'button';
      remove.title = 'この行を削除';
      remove.addEventListener('click', () => {
        const index = rows.indexOf(controls);
        if (index >= 0) rows.splice(index, 1);
        row.remove();
        if (rows.length === 0) addSheetRow();
      });
      appendSheetCell(row, remove);
      rows.push(controls);
      rowsHost.appendChild(row);
    };

    for (let index = 0; index < bulkInitialRowCount('item'); index += 1) addSheetRow();
    sheet.appendChild(rowsHost);
    details.appendChild(sheet);

    const sheetActions = createElement('div', 'ytar2e-actions');
    const addRowButton = createElement('button', 'ytar2e-button', '行追加');
    addRowButton.type = 'button';
    addRowButton.addEventListener('click', () => addSheetRow());
    const addFromSheetButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '表から追加');
    addFromSheetButton.type = 'button';
    addFromSheetButton.addEventListener('click', event => runDocumentAction('item', event.currentTarget, async () => {
      const items = [];
      for (const controls of rows) {
        const fields = controls.fields;
        const hasInput = rowHasBulkInput(fields, ['name', 'type', 'level', 'weight', 'price', 'mountType', 'storageCapacity', 'storageTargetType', 'storageMaxItemWeight', 'storageMaxCount', 'effect', 'storageNote']);
        if (!hasInput) continue;
        const kind = normalizeInventoryKind(fields.kind.value);
        const storageMode = kind === 'item' && normalizeText(fields.type.value) === '収納'
          ? normalizeStorageMode(fields.storageMode.value)
          : 'none';
        items.push({
          kind,
          name: fields.name.value,
          type: normalizeText(fields.type.value) || (kind === 'mount' ? '乗物' : ''),
          level: fields.level.value,
          weight: fields.weight.value,
          price: fields.price.value,
          mountType: kind === 'mount' ? fields.mountType.value : '',
          effect: fields.effect.value,
          storage: {
            mode: storageMode,
            capacityBonus: storageMode === 'capacity' ? fields.storageCapacity.value : 0,
            targetType: storageMode === 'zeroWeight' ? fields.storageTargetType.value : '',
            maxItemWeight: storageMode === 'zeroWeight' ? fields.storageMaxItemWeight.value : 0,
            maxCount: storageMode === 'zeroWeight' ? fields.storageMaxCount.value : 0,
            note: storageMode === 'zeroWeight' ? fields.storageNote.value : ''
          }
        });
      }
      if (items.length === 0) {
        showToast('追加する行を入力してください');
        return;
      }
      try {
        const result = await appendItemFromDocument({ schemaVersion: CURRENT_SCHEMA_VERSION, items }, '表形式まとめ追加');
        rows.splice(0, rows.length);
        clearElement(rowsHost);
        for (let index = 0; index < 6; index += 1) addSheetRow();
        showToast(`${result.count}件追加しました`);
        renderCurrentTab({ resetBulk: 'item' });
      } catch (error) {
        showToast(`追加できませんでした: ${formatUserError(error)}`);
      }
    }));
    sheetActions.appendChild(addRowButton);
    sheetActions.appendChild(addFromSheetButton);
    details.appendChild(sheetActions);

    const jsonDetails = createElement('details', 'ytar2e-json-paste');
    jsonDetails.appendChild(createElement('summary', '', 'JSON貼り付け'));
    jsonDetails.appendChild(createElement('div', 'ytar2e-card-meta', '外部で作ったデータを既存DBへ追加するときに使います。'));
    const textarea = createElement('textarea', 'ytar2e-textarea');
    textarea.placeholder = '[{"name":"サンプル回復アイテム","type":"ポーション","weight":1,"price":30}]';
    jsonDetails.appendChild(textarea);
    const actions = createElement('div', 'ytar2e-actions');
    const addButton = createElement('button', 'ytar2e-button', '貼り付け内容を追加');
    addButton.type = 'button';
    addButton.addEventListener('click', event => runDocumentAction('item', event.currentTarget, async () => {
      try {
        const result = await appendItemFromDocument(textarea.value, '貼り付けJSON');
        textarea.value = '';
        showToast(`${result.count}件追加しました`);
        renderCurrentTab({ resetBulk: 'item' });
      } catch (error) {
        showToast(`追加できませんでした: ${formatUserError(error)}`);
      }
    }));
    actions.appendChild(addButton);
    jsonDetails.appendChild(actions);
    details.appendChild(jsonDetails);
    return details;
  }

function renderItemEditForm(item, embedded) {
    const form = createElement('form', `${embedded ? 'ytar2e-inline-form' : 'ytar2e-card'} ytar2e-item-form`);
    bindEditDraft(form, item);
    form.addEventListener('submit', event => {
      event.preventDefault();
      runDocumentAction('item', form.querySelector('[type="submit"]'), () => saveItemEditForm(form));
    });

    form.appendChild(createElement('h3', 'ytar2e-card-title', state.itemEditingId ? 'アイテムを編集' : 'アイテムを追加'));
    form.appendChild(createElement('div', 'ytar2e-form-guide ytar2e-section', '区分と種別に合わせて必要な欄だけ表示します。候補にない語も直接入力できます。'));

    const nameSection = createElement('div', 'ytar2e-section');
    const nameInput = appendLabeledInput(nameSection, '名前 *', 'name', 'text', item.name);
    nameInput.required = true;
    nameInput.addEventListener('invalid', () => nameInput.setCustomValidity('名前を入力してください'));
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
    form.appendChild(nameSection);

    const topGrid = createElement('div', 'ytar2e-grid ytar2e-section');
    const kindInput = appendLabeledSelect(topGrid, '区分', 'kind', INVENTORY_KIND_OPTIONS, normalizeInventoryKind(item.kind));
    const typeInput = appendLabeledDatalistInput(topGrid, '種別', 'type', INVENTORY_TYPE_OPTIONS, item.type, '例: 道具、ポーション、乗物', 'ytar2e-list-item-edit-type');
    form.appendChild(topGrid);

    const valueGrid = createElement('div', 'ytar2e-grid ytar2e-section ytar2e-item-form-values');
    appendLabeledDatalistInput(valueGrid, 'Lv', 'level', ITEM_MARKER_OPTIONS, item.level, 'アイテムは1以上、乗物は―可');
    appendLabeledDatalistInput(valueGrid, '重量', 'weight', ITEM_MARKER_OPTIONS, item.weight, 'アイテムは0以上、乗物は―可');
    appendLabeledDatalistInput(valueGrid, '価格', 'price', ITEM_PRICE_OPTIONS, item.price, '0以上、購入不可、―');
    const mountTypeInput = appendLabeledDatalistInput(valueGrid, 'タイプ', 'mountType', MOUNT_TYPE_OPTIONS, item.mountType, '例: 個人、大型');
    mountTypeInput.parentElement.classList.add('ytar2e-item-form-mount-only');
    form.appendChild(valueGrid);

    const effectSection = createElement('div', 'ytar2e-section ytar2e-item-form-effect');
    appendLabeledTextarea(effectSection, '効果・解説', 'effect', item.effect);
    form.appendChild(effectSection);

    const storage = storageInfo(item);
    const storageIntro = createElement('div', 'ytar2e-form-guide ytar2e-section ytar2e-item-form-storage', '収納アイテムはどちらかの収納タイプを選んで、必要な値だけ入力します。');
    form.appendChild(storageIntro);
    const storageModeGrid = createElement('div', 'ytar2e-grid ytar2e-section ytar2e-item-form-storage');
    const initialStorageMode = normalizeStorageMode(storage.mode) === 'none' && normalizeText(item.type) === '収納'
      ? 'capacity'
      : normalizeStorageMode(storage.mode);
    const storageModeInput = appendLabeledSelect(storageModeGrid, '収納タイプ', 'storageMode', STORAGE_EDIT_MODE_OPTIONS, initialStorageMode);
    form.appendChild(storageModeGrid);

    const storageCapacityGrid = createElement('div', 'ytar2e-grid ytar2e-section ytar2e-item-form-storage-capacity');
    appendLabeledInput(storageCapacityGrid, '収納重量増加', 'storageCapacity', 'number', storage.capacityBonus);
    form.appendChild(storageCapacityGrid);

    const storageZeroGrid = createElement('div', 'ytar2e-grid ytar2e-section ytar2e-item-form-storage-zero');
    appendLabeledDatalistInput(storageZeroGrid, '収納対象', 'storageTargetType', INVENTORY_ITEM_TYPE_OPTIONS, storage.targetType, '例: ポーション');
    appendLabeledInput(storageZeroGrid, '単体重量上限', 'storageMaxItemWeight', 'number', storage.maxItemWeight);
    appendLabeledInput(storageZeroGrid, '収納個数上限', 'storageMaxCount', 'number', storage.maxCount);
    form.appendChild(storageZeroGrid);

    const storageNoteSection = createElement('div', 'ytar2e-section ytar2e-item-form-storage-zero');
    appendLabeledTextarea(storageNoteSection, '収納メモ', 'storageNote', storage.note);
    form.appendChild(storageNoteSection);

    const actions = createElement('div', 'ytar2e-actions');
    const saveButton = createElement('button', 'ytar2e-button ytar2e-button-primary', '保存');
    saveButton.type = 'submit';
    actions.appendChild(saveButton);
    const cancelButton = createElement('button', 'ytar2e-button', 'キャンセル');
    cancelButton.type = 'button';
    cancelButton.addEventListener('click', () => {
      state.itemEditingId = '';
      state.itemEditDraft = null;
      renderCurrentTab();
    });
    actions.appendChild(cancelButton);
    form.appendChild(actions);

    const syncVisibility = () => syncItemEditFormVisibility(form);
    kindInput.addEventListener('change', syncVisibility);
    typeInput.addEventListener('input', syncVisibility);
    typeInput.addEventListener('change', syncVisibility);
    storageModeInput.addEventListener('change', syncVisibility);
    syncVisibility();

    return form;
  }

function syncItemEditFormVisibility(form) {
    const typeInput = form.elements.type;
    if (!typeInput || !form.elements.kind || !form.elements.storageMode) return;

    const kind = normalizeInventoryKind(form.elements.kind.value);
    const currentType = normalizeText(typeInput.value);
    if (kind === 'mount' && (!currentType || INVENTORY_ITEM_TYPE_OPTIONS.includes(currentType))) {
      typeInput.value = '乗物';
    } else if (kind === 'item' && INVENTORY_MOUNT_TYPE_OPTIONS.includes(currentType)) {
      typeInput.value = '';
    }

    const typeOptions = kind === 'mount' ? INVENTORY_MOUNT_TYPE_OPTIONS : INVENTORY_ITEM_TYPE_OPTIONS;
    replaceDatalistOptions('ytar2e-list-item-edit-type', typeOptions);

    const isStorage = kind === 'item' && normalizeText(typeInput.value) === '収納';
    const storageMode = isStorage ? normalizeStorageMode(form.elements.storageMode.value) : 'none';
    setHiddenForAll(form, '.ytar2e-item-form-values', false);
    setHiddenForAll(form, '.ytar2e-item-form-mount-only', kind !== 'mount');
    setHiddenForAll(form, '.ytar2e-item-form-effect', false);
    setHiddenForAll(form, '.ytar2e-item-form-storage', !isStorage);
    setHiddenForAll(form, '.ytar2e-item-form-storage-capacity', !isStorage || storageMode !== 'capacity');
    setHiddenForAll(form, '.ytar2e-item-form-storage-zero', !isStorage || storageMode !== 'zeroWeight');
  }

function setHiddenForAll(root, selector, hidden) {
    root.querySelectorAll(selector).forEach(element => {
      element.hidden = hidden;
    });
  }

async function saveItemEditForm(form) {
    const existing = state.items.find(item => item.id === state.itemEditingId);
    const timestamp = nowIso();
    const kind = normalizeInventoryKind(form.elements.kind.value);
    const type = normalizeText(form.elements.type.value);
    const isStorage = kind === 'item' && type === '収納';
    const priorStorage = storageInfo(existing || {});
    const storageMode = isStorage ? normalizeStorageMode(form.elements.storageMode.value) : priorStorage.mode;
    const raw = {
      id: state.itemEditingId || generateId(),
      createdAt: existing && isValidIsoTimestamp(existing.createdAt) ? existing.createdAt : timestamp,
      updatedAt: timestamp,
      kind,
      name: form.elements.name.value,
      type: type || (kind === 'mount' ? '乗物' : ''),
      level: form.elements.level.value,
      weight: form.elements.weight.value,
      price: form.elements.price.value,
      mountType: kind === 'mount' ? form.elements.mountType.value : '',
      effect: form.elements.effect.value,
      storage: !isStorage ? clone(priorStorage) : {
        mode: storageMode,
        capacityBonus: storageMode === 'capacity' ? form.elements.storageCapacity.value : 0,
        targetType: storageMode === 'zeroWeight' ? form.elements.storageTargetType.value : '',
        maxItemWeight: storageMode === 'zeroWeight' ? form.elements.storageMaxItemWeight.value : 0,
        maxCount: storageMode === 'zeroWeight' ? form.elements.storageMaxCount.value : 0,
        note: form.elements.storageNote.value
      }
    };

    const normalized = normalizeItemDocument({ schemaVersion: CURRENT_SCHEMA_VERSION, items: [raw] }).document.items[0];
    if (!normalizeText(normalized.name)) {
      showToast('名前を入力してください');
      return;
    }

    const existingIndex = state.items.findIndex(item => item.id === state.itemEditingId);
    if (existingIndex >= 0) {
      state.items.splice(existingIndex, 1, normalized);
    } else {
      state.items.push(normalized);
    }
    state.itemEditingId = '';
    state.itemEditDraft = null;
    state.itemDirty = true;
    renderCurrentTab();
    if (!await persistOrWarn('item')) return;
    showToast('保存しました');
  }
