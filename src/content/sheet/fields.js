'use strict';

let sheetWriteCapture = null;

function captureSheetWrites(action) {
    const prior = sheetWriteCapture;
    const writes = new Map();
    sheetWriteCapture = writes;
    try {
      const result = action();
      for (const [field, entry] of writes) {
        for (const property of Object.keys(entry.after)) entry.after[property] = (property === 'display' ? field.style : field)[property];
      }
      return { result, writes };
    }
    finally { sheetWriteCapture = prior; }
  }

function writeSheetProperty(field, property, value) {
    const target = property === 'display' ? field.style : field;
    if (sheetWriteCapture) {
      if (!sheetWriteCapture.has(field)) sheetWriteCapture.set(field, { before: {}, after: {} });
      const entry = sheetWriteCapture.get(field);
      if (!Object.hasOwn(entry.before, property)) entry.before[property] = target[property];
      target[property] = value;
      entry.after[property] = target[property];
    } else target[property] = value;
  }

function sheetWritesMatch(writes) {
    return Array.from(writes).every(([field, entry]) => field.isConnected && Object.entries(entry.after).every(([property, value]) => property === 'display' || field[property] === value));
  }

function recordSheetDisplayChange(field, before) {
    if (!sheetWriteCapture || field.style.display === before) return;
    if (!sheetWriteCapture.has(field)) sheetWriteCapture.set(field, { before: {}, after: {} });
    const entry = sheetWriteCapture.get(field);
    if (!Object.hasOwn(entry.before, 'display')) entry.before.display = before;
    entry.after.display = field.style.display;
  }

function restoreSheetWrites(writes) {
    const restoreDisplay = new Set(Array.from(writes).filter(([field, entry]) => field.style.display === entry.after.display).map(([field]) => field));
    for (const [field, entry] of writes) {
      for (const [property, value] of Object.entries(entry.before)) {
        if (property === 'display' && !restoreDisplay.has(field)) continue;
        if (property === 'value') setElementValue(field, value);
        else {
          writeSheetProperty(field, property, value);
          if (property === 'checked') {
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      }
    }
  }

function escapeAttrName(name) {
    return String(name).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

function getField(rootDocument, fieldName) {
    return rootDocument.querySelector(`[name="${escapeAttrName(fieldName)}"]`);
  }

function getFields(rootDocument, fieldName) {
    if (!rootDocument) return [];
    if (typeof rootDocument.getElementsByName === 'function') {
      return Array.from(rootDocument.getElementsByName(fieldName));
    }
    if (typeof rootDocument.querySelectorAll === 'function') {
      return Array.from(rootDocument.querySelectorAll(`[name="${escapeAttrName(fieldName)}"]`));
    }
    return [];
  }

function getFieldAt(rootDocument, fieldName, index) {
    const fields = getFields(rootDocument, fieldName);
    return fields[index] || null;
  }

function setElementValue(field, value) {
    if (!field) return false;
    let text = value == null ? '' : String(value);
    if (field.tagName === 'INPUT' && !['checkbox', 'radio', 'hidden'].includes(field.type)) text = text.replace(/[\r\n]+/g, ' / ');
    writeSheetProperty(field, 'value', text);
    const matched = field.value === text;
    if (!matched) state.sheetWriteFailures = (state.sheetWriteFailures || 0) + 1;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return matched;
  }

function setFieldValue(rootDocument, fieldName, value) {
    return setElementValue(getField(rootDocument, fieldName), value);
  }

function setFieldChecked(rootDocument, fieldName, checked) {
    const field = getField(rootDocument, fieldName);
    if (!field) return false;
    writeSheetProperty(field, 'checked', Boolean(checked));
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

function callWindowFunction(targetWindow, name, args = []) {
    const root = targetWindow?.document || document;
    const failed = () => {
      if (root === document && document.body && /^(calc|chg|change|cE$)/.test(name)) {
        state.pageCallFailed = true;
        addRuntimeWarning('sheet-calculation', 'シートの再計算を実行できませんでした。保存前に計算結果を確認してください。');
      }
      return false;
    };
    if (targetWindow && typeof targetWindow[name] === 'function') {
      try { targetWindow[name](...args); return true; } catch (_) { return failed(); }
    }
    const rootDocument = targetWindow && targetWindow.document ? targetWindow.document : document;
    const CustomEventCtor = targetWindow && targetWindow.CustomEvent
      ? targetWindow.CustomEvent
      : (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
    if (rootDocument && typeof rootDocument.dispatchEvent === 'function' && CustomEventCtor) {
      const requestId = generateId();
      let success = false;
      const receive = event => {
        if (event.detail?.requestId === requestId) success = event.detail.success === true;
      };
      rootDocument.addEventListener('ytar2e:page-function-result', receive);
      try {
        rootDocument.dispatchEvent(new CustomEventCtor(PAGE_FUNCTION_REQUEST_EVENT, { detail: { requestId, name, args } }));
      } finally { rootDocument.removeEventListener('ytar2e:page-function-result', receive); }
      return success || failed();
    }
    return failed();
  }

function isHokanjoSheet(rootDocument = document) {
    const game = getField(rootDocument, 'game');
    return Boolean(
      rootDocument
      && rootDocument.forms
      && rootDocument.forms.MAKING
      && game
      && game.value === 'ara2'
      && getField(rootDocument, 'IR_name')
    );
  }

function isEditableSheet(rootDocument = document, targetWindow = window) {
    const mode = new URLSearchParams(targetWindow.location.search || '').get('mode');
    const modeAllowed = !mode || ['blanksheet', 'edit', 'make', 'copy'].includes(mode);
    if (modeAllowed && Boolean(getField(rootDocument, 'armamentHandRName'))) return true;
    return isHokanjoSheet(rootDocument);
  }
