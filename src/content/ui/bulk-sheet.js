'use strict';


function applyBulkSheetLayout(row, columns, minWidth) {
    row.style.gridTemplateColumns = columns;
    row.style.minWidth = minWidth;
  }

function appendBulkSheetCell(row, child) {
    const cell = createElement('div', 'ytar2e-sheet-cell');
    cell.appendChild(child);
    row.appendChild(cell);
    return cell;
  }

function createBulkSheetHeader(headers, columns, minWidth) {
    const header = createElement('div', 'ytar2e-sheet-row ytar2e-sheet-head');
    applyBulkSheetLayout(header, columns, minWidth);
    headers.forEach(label => {
      header.appendChild(createElement('div', 'ytar2e-sheet-cell', label));
    });
    return header;
  }

function createBulkSheetInput(name, placeholder, listId, inputMode) {
    const multiline = ['memo', 'note', 'effect', 'description'].includes(name);
    const input = createElement(multiline ? 'textarea' : 'input', 'ytar2e-sheet-input');
    input.name = name;
    if (multiline) input.rows = 1; else input.type = 'text';
    if (placeholder) input.placeholder = placeholder;
    if (listId) input.setAttribute('list', listId);
    if (inputMode) input.inputMode = inputMode;
    return input;
  }

function createBulkSheetCheckbox(name, checked = false) {
    const label = createElement('label', 'ytar2e-sheet-check');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = name;
    input.checked = Boolean(checked);
    label.appendChild(input);
    return label;
  }



function bulkSheetControlValue(control) {
    const field = control && control.matches && control.matches('label') ? control.querySelector('input, select, textarea') : control;
    if (!field) return '';
    if (field.type === 'checkbox') return field.checked ? '1' : '';
    return field.value;
  }

function setBulkSheetControlValue(control, value) {
    const field = control && control.matches && control.matches('label') ? control.querySelector('input, select, textarea') : control;
    if (!field) return;
    if (field.type === 'checkbox') {
      field.checked = normalizeBoolean(value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (field.tagName === 'SELECT') {
      const text = normalizeText(value);
      const option = Array.from(field.options).find(entry => entry.value === text || normalizeText(entry.textContent) === text);
      if (option) {
        field.value = option.value;
      } else {
        const added = document.createElement('option');
        added.value = text;
        added.textContent = text;
        field.appendChild(added);
        field.value = text;
      }
    } else {
      field.value = value == null ? '' : String(value);
    }
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

function rowHasBulkInput(fields, names) {
    return names.some(name => normalizeText(bulkSheetControlValue(fields[name])));
  }

function attachBulkSheetPaste(control, controls, fieldName, fieldOrder, rows, addRow) {
    const field = control && control.matches && control.matches('label') ? control.querySelector('input, select, textarea') : control;
    if (!field) return;
    field.addEventListener('paste', event => {
      const text = event.clipboardData && event.clipboardData.getData('text/plain');
      if (!text || (!/[\t\r\n]/.test(text) && !(fieldName === fieldOrder[0] && /,|、/.test(text)))) return;
      event.preventDefault();
      const startRow = rows.indexOf(controls);
      const startColumn = fieldOrder.indexOf(fieldName);
      if (startRow < 0 || startColumn < 0) return;
      let parsed;
      try { parsed = parseDelimitedRows(text); }
      catch (error) { showToast(error.message); return; }
      const headers = { name: ['name', '名前', '名称', '装備名', 'スキル名', 'アイテム名'], weight: ['weight', '重量'], price: ['price', '価格'], type: ['type', '種別'], slots: ['slots', '部位', 'スロット'], kind: ['kind', '区分'], timing: ['timing', 'タイミング'], effect: ['effect', '効果'], memo: ['memo', 'メモ'] };
      if (parsed[0]?.length > 1 && parsed[0].every((cell, index) => headers[fieldOrder[startColumn + index]]?.includes(normalizeText(cell).toLowerCase()))) parsed.shift();
      if (startRow + parsed.length > 1000 && parsed.length <= 1000 && !confirmLargeImport('表が1000行を超えます。')) return;
      if (parsed.length === 1 && parsed[0].length === 1 && typeof field.setRangeText === 'function') {
        field.setRangeText(parsed[0][0], field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      parsed.forEach((cells, rowOffset) => {
        while (rows.length <= startRow + rowOffset) addRow();
        const targetControls = rows[startRow + rowOffset];
        cells.forEach((cell, columnOffset) => {
          const targetName = fieldOrder[startColumn + columnOffset];
          if (!targetName || !targetControls.fields[targetName]) return;
          setBulkSheetControlValue(targetControls.fields[targetName], cell);
        });
      });
    });
  }

function attachBulkSheetPasteToFields(controls, fieldOrder, rows, addRow) {
    for (const fieldName of fieldOrder) {
      attachBulkSheetPaste(controls.fields[fieldName], controls, fieldName, fieldOrder, rows, addRow);
    }
  }

function createBulkSheetRemoveButton(rows, controls, row, fallback) {
    const remove = createElement('button', 'ytar2e-sheet-remove', '×');
    remove.type = 'button';
    remove.title = 'この行を削除';
    remove.addEventListener('click', () => {
      const index = rows.indexOf(controls);
      if (index >= 0) rows.splice(index, 1);
      row.remove();
      if (rows.length === 0 && typeof fallback === 'function') fallback();
    });
    return remove;
  }

function createJsonPasteDetails(description, placeholder, onAdd) {
    const jsonDetails = createElement('details', 'ytar2e-json-paste');
    jsonDetails.appendChild(createElement('summary', '', 'JSON貼り付け'));
    jsonDetails.appendChild(createElement('div', 'ytar2e-card-meta', description));
    const textarea = createElement('textarea', 'ytar2e-textarea');
    textarea.name = 'jsonPaste';
    textarea.placeholder = placeholder;
    jsonDetails.appendChild(textarea);
    const actions = createElement('div', 'ytar2e-actions');
    const addButton = createElement('button', 'ytar2e-button', '貼り付け内容を追加');
    addButton.type = 'button';
    addButton.addEventListener('click', async () => {
      await runDocumentAction(state.activeKind, addButton, () => onAdd(textarea));
    });
    actions.appendChild(addButton);
    jsonDetails.appendChild(actions);
    return jsonDetails;
  }
