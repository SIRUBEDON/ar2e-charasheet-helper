'use strict';

const editDraftStatus = new WeakMap();

function hasChangedEditDraft(kind) {
    const draft = kind === 'skill' ? state.skillEditDraft : kind === 'item' ? state.itemEditDraft : state.editDraft;
    return Boolean(draft && editDraftStatus.get(draft)?.changed);
  }
function performSheetActionWithUndo(label, action, rootDocument = document, targetWindow = window) {
    const fields = () => Array.from(rootDocument.querySelectorAll('input[name], select[name], textarea[name]')).filter(field => !field.closest('#ytar2e-panel'));
    const snapshot = field => ({ value: field.value, checked: Boolean(field.checked), display: field.style.display });
    const before = new Map(fields().map(field => [field, snapshot(field)]));
    const purchaseState = new Set(CURRENT_PURCHASE_BATCHES.get(rootDocument) || []);
    const optionsBefore = new Set(fields().flatMap(field => Array.from(field.options || [])));
    state.sheetWriteFailures = 0;
    state.pageCallFailed = false;
    state.sheetActionRunning = true;
    let result, actionError = null;
    try { result = action(); } catch (error) { actionError = error; result = false; } finally { state.sheetActionRunning = false; }
    const changed = fields().filter(field => !before.has(field) || JSON.stringify(before.get(field)) !== JSON.stringify(snapshot(field))).map(field => ({ field, before: before.get(field), after: snapshot(field) }));
    const addedRows = new Set(changed.filter(entry => !entry.before).map(entry => entry.field.closest('#skills-table > tbody, #Table_skill tbody tr, #Table_ippanskill tbody tr, #Table_item tbody tr')).filter(row => row && Array.from(row.querySelectorAll('[name]')).every(field => !before.has(field))));
    const addedOptions = fields().flatMap(field => Array.from(field.options || [])).filter(option => !optionsBefore.has(option));
    const restore = (notify = true) => {
      if (changed.some(entry => !entry.field.isConnected || JSON.stringify(snapshot(entry.field)) !== JSON.stringify(entry.after))) {
        showToast('転記先が後から変更されています。現在の入力を保護して取り消しを中止しました。');
        return false;
      }
      for (const entry of changed) {
        if (!entry.before) { setElementValue(entry.field, entry.field.defaultValue || ''); continue; }
        if ('checked' in entry.field) entry.field.checked = entry.before.checked;
        setElementValue(entry.field, entry.before.value);
        entry.field.style.display = entry.before.display;
      }
      addedRows.forEach(row => row.remove());
      addedOptions.forEach(option => option.remove());
      CURRENT_PURCHASE_BATCHES.set(rootDocument, purchaseState);
      const names = isHokanjoSheet(rootDocument) ? ['chgBattle', 'chgPrice', 'chgWeight', 'chgItemWeight', 'chgItemPrice', 'changeSkillLevel', 'changeippanSkillLevel', 'cE'] : ['calcBattle', 'calcSkills', 'calcLvUpSkills', 'calcWeight', 'calcCash'];
      names.forEach(name => callWindowFunction(targetWindow, name));
      if (notify) showToast('転記を元に戻しました');
    };
    if (state.sheetWriteFailures || actionError) {
      if (changed.length) restore(false);
      showToast(actionError ? formatUserError(actionError) : '入力欄で受け付けられない値があるため、転記を中止しました。');
      return false;
    }
    if (changed.length) showUndoToast(result ? label : '一部の転記が完了しませんでした', restore);
    return result;
  }

async function runDocumentAction(kind, button, action) {
    state.pendingActions ||= {};
    if (state.pendingActions[kind]) return false;
    if (state.externalUpdates[kind] || state.blockedKinds[kind]) {
      showToast('保存データを確認して再読込してから操作してください。');
      return false;
    }
    const editorKeys = kind === 'equipment' ? ['editingId', 'editDraft', 'dirty'] : kind === 'skill' ? ['skillEditingId', 'skillEditDraft', 'skillDirty'] : ['itemEditingId', 'itemEditDraft', 'itemDirty'];
    const before = currentDocument(kind);
    const favorites = [...state.favorites[kind]];
    const source = sourceLabelForKind(kind);
    const editor = Object.fromEntries(editorKeys.map(key => [key, clone(state[key])]));
    const handle = state.fileHandles[kind], handleName = state.fileHandleNames[kind];
    const revision = state.revisions[kind];
    state.pendingActions[kind] = true;
    state.lastSaveStatus[kind] = true;
    if (button) button.disabled = true;
    let error = null;
    try {
      await action();
      if (state.lastSaveStatus[kind]) return true;
    } catch (caught) { error = caught; }
    finally {
      state.pendingActions[kind] = false;
      if (button) button.disabled = false;
    }
    assignDocument(kind, normalizeByKind(kind, before, { stored: true }), source, editor[editorKeys[2]]);
    Object.assign(state, editor);
    state.revisions[kind] = revision;
    state.fileHandles[kind] = handle;
    state.fileHandleNames[kind] = handleName;
    state.favorites[kind] = [...new Set([...state.favorites[kind], ...favorites])];
    await persistFavorites();
    renderCurrentTab();
    showToast(error ? `変更を中止しました: ${formatUserError(error)}` : '保存できなかったため、画面の変更を元に戻しました。');
    return false;
  }


function createElement(tagName, className, text) {
    const el = document.createElement(tagName);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

function clearElement(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

function debounce(fn, delay) {
    let timer = null;
    return (...args) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, delay);
    };
  }

function appendShowMoreButton(list, total, limit, onMore) {
    if (total <= limit) return;
    const rest = total - limit;
    const more = createElement('button', 'ytar2e-button ytar2e-show-more', `さらに表示（残り${rest}件）`);
    more.type = 'button';
    more.addEventListener('click', () => preservePanelScroll(onMore));
    list.appendChild(more);
  }

function preservePanelScroll(render) {
    const scroller = state.els.content;
    const top = scroller && scroller.scrollTop;
    const left = scroller && scroller.scrollLeft;
    render();
    if (scroller) {
      scroller.scrollTop = top;
      scroller.scrollLeft = left;
    }
  }

function resultSummaryText(total, limit, registered) {
    const shown = Math.min(total, limit);
    const hits = shown < total ? `${shown}/${total}件表示` : `${total}件`;
    return total === registered ? hits : `${hits}（全${registered}件）`;
  }

function resultSummaryTitle(total, limit, registered) {
    return `${Math.min(total, limit)}件を表示中 / 条件に合う${total}件 / DBの登録${registered}件`;
  }

function formatNumber(value) {
    const number = toInteger(value);
    return number > 0 ? `+${number}` : String(number);
  }

function formatEquipmentLevel(value) {
    const level = toNonNegativeInteger(value);
    return level > 0 ? String(level) : '―';
  }

function appendControl(parent, labelText, control) {
    const wrap = createElement('label');
    wrap.appendChild(createElement('span', 'ytar2e-label', labelText));
    wrap.appendChild(control);
    parent.appendChild(wrap);
    return control;
  }

function bindEditDraft(form, item) {
    const fingerprint = () => JSON.stringify(Array.from(form.querySelectorAll('[name]'), el => [el.name, el.value, el.type === 'checkbox' && el.checked]));
    if (!editDraftStatus.has(item)) editDraftStatus.set(item, { initial: fingerprint(), changed: false });
    const sync = () => {
      editDraftStatus.get(item).changed = fingerprint() !== editDraftStatus.get(item).initial;
      for (const el of form.querySelectorAll('[name]')) {
        const name = el.name;
        if (name === 'slots') {
          item.slots = Array.from(form.querySelectorAll('[name="slots"]:checked'), input => input.value);
        } else if (name.startsWith('link') && ['linkTag', 'linkThreshold', 'linkEffect'].includes(name)) {
          item.link ||= {};
          item.link[name.slice(4).replace(/^./, char => char.toLowerCase())] = el.value;
        } else if (name.startsWith('storage') && item.storage) {
          if (form.elements.kind?.value !== 'item' || normalizeText(form.elements.type?.value) !== '収納') continue;
          const keys = { storageMode: 'mode', storageCapacity: 'capacityBonus', storageTargetType: 'targetType', storageMaxItemWeight: 'maxItemWeight', storageMaxCount: 'maxCount', storageNote: 'note' };
          if (keys[name]) item.storage[keys[name]] = el.value;
        } else if (name === 'description') { item.note = el.value; item.effectMemo = ''; }
        else if (Object.hasOwn(item, name)) item[name] = el.type === 'checkbox' ? el.checked : el.value;
      }
    };
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
  }

function appendLabeledInput(parent, labelText, name, type, value, placeholder) {
    const wrap = createElement('label');
    const label = createElement('span', 'ytar2e-label', labelText);
    const input = createElement('input', 'ytar2e-input');
    input.type = type;
    if (type === 'number' && ['storageCapacity', 'storageMaxItemWeight', 'storageMaxCount'].includes(name)) input.min = '0';
    input.name = name;
    input.value = value == null ? '' : String(value);
    if (placeholder) input.placeholder = placeholder;
    wrap.appendChild(label);
    wrap.appendChild(input);
    parent.appendChild(wrap);
    return input;
  }

function appendLabeledDatalistInput(parent, labelText, name, options, value, placeholder, listIdOverride) {
    const wrap = createElement('label');
    const label = createElement('span', 'ytar2e-label', labelText);
    const input = createElement('input', 'ytar2e-input');
    const listId = listIdOverride || `ytar2e-${state.activeKind}-list-${name}`;
    input.type = 'text';
    input.name = name;
    input.setAttribute('list', listId);
    input.value = value == null ? '' : String(value);
    if (placeholder) input.placeholder = placeholder;

    ensureDatalist(listId, options);

    wrap.appendChild(label);
    wrap.appendChild(input);
    parent.appendChild(wrap);
    return input;
  }

function ensureDatalist(id, options) {
    let datalist = document.getElementById(id);
    if (!datalist) {
      datalist = document.createElement('datalist');
      datalist.id = id;
      document.body.appendChild(datalist);
    }
    const existing = new Set(Array.from(datalist.querySelectorAll('option')).map(option => option.value));
    for (const optionDef of options) {
      const optionValue = typeof optionDef === 'object' ? normalizeText(optionDef.value) : normalizeText(optionDef);
      const optionLabel = typeof optionDef === 'object' ? normalizeText(optionDef.label) : '';
      if (!optionValue || existing.has(optionValue)) continue;
      const option = document.createElement('option');
      option.value = optionValue;
      if (optionLabel && optionLabel !== optionValue) option.label = optionLabel;
      datalist.appendChild(option);
      existing.add(optionValue);
    }
    return datalist;
  }

function replaceDatalistOptions(id, options) {
    const datalist = ensureDatalist(id, []);
    clearElement(datalist);
    const seen = new Set();
    for (const optionValue of options) {
      const text = normalizeText(optionValue);
      if (!text || seen.has(text)) continue;
      const option = document.createElement('option');
      option.value = text;
      datalist.appendChild(option);
      seen.add(text);
    }
    return datalist;
  }

function appendLabeledSelect(parent, labelText, name, options, value) {
    const wrap = createElement('label');
    const label = createElement('span', 'ytar2e-label', labelText);
    const select = createElement('select', 'ytar2e-select');
    select.name = name;
    for (const optionDef of options) {
      const optionValue = typeof optionDef === 'object' ? optionDef.value : optionDef;
      const optionLabel = typeof optionDef === 'object' ? optionDef.label : optionDef;
      const option = document.createElement('option');
      option.value = optionValue;
      option.textContent = optionLabel;
      option.selected = optionValue === value;
      select.appendChild(option);
    }
    wrap.appendChild(label);
    wrap.appendChild(select);
    parent.appendChild(wrap);
    return select;
  }

function appendLabeledTextarea(parent, labelText, name, value) {
    const wrap = createElement('label');
    const label = createElement('span', 'ytar2e-label', labelText);
    const textarea = createElement('textarea', 'ytar2e-textarea');
    textarea.name = name;
    textarea.value = value == null ? '' : String(value);
    wrap.appendChild(label);
    wrap.appendChild(textarea);
    parent.appendChild(wrap);
    return textarea;
  }
