'use strict';


function appendCashbookEntry(label, amount, rootDocument = document, targetWindow = window) {
    const cashbook = getField(rootDocument, 'cashbook');
    const integerAmount = toInteger(amount);
    if (!cashbook) {
      const money = getField(rootDocument, 'money');
      if (!money) return false;
      money.value = String(toInteger(money.value) + integerAmount);
      money.dispatchEvent(new Event('input', { bubbles: true }));
      money.dispatchEvent(new Event('change', { bubbles: true }));
      callWindowFunction(targetWindow, 'chgPrice');
      callWindowFunction(targetWindow, 'cE');
      return true;
    }
    const sign = integerAmount >= 0 ? '+' : '';
    const safeLabel = String(label).replace(/[\r\n]+/g, ' ').replace(/::/g, '：：');
    const line = `${safeLabel}::${sign}${integerAmount}`;
    const current = String(cashbook.value || '').trimEnd();
    cashbook.value = current ? `${current}\n${line}` : line;
    cashbook.dispatchEvent(new Event('input', { bubbles: true }));
    cashbook.dispatchEvent(new Event('change', { bubbles: true }));
    callWindowFunction(targetWindow, 'calcCash');
    return true;
  }

function appendEquipmentPurchaseToCashbook(item, rootDocument = document, targetWindow = window) {
    const price = Math.abs(toInteger(item && item.price));
    if (!item || price <= 0) return false;
    const applied = appendCashbookEntry(item.name || '装備購入', -price, rootDocument, targetWindow);
    if (applied) rememberCurrentPurchaseBatch([item], rootDocument);
    return applied;
  }

function captureCashbookSnapshot(rootDocument = document) {
    const cashbook = getField(rootDocument, 'cashbook');
    if (cashbook) return { field: 'cashbook', value: String(cashbook.value || '') };
    const money = getField(rootDocument, 'money');
    return money ? { field: 'money', value: String(money.value || '') } : null;
  }

function restoreCashbookSnapshot(snapshot, rootDocument = document, targetWindow = window) {
    if (!snapshot || !snapshot.field) return false;
    const restored = setFieldValue(rootDocument, snapshot.field, snapshot.value);
    if (restored) CURRENT_PURCHASE_BATCHES.delete(rootDocument);
    if (!restored) return false;
    if (snapshot.field === 'cashbook') {
      callWindowFunction(targetWindow, 'calcCash');
    } else {
      callWindowFunction(targetWindow, 'chgPrice');
      callWindowFunction(targetWindow, 'cE');
    }
    return true;
  }

function cashbookLine(label, amount) {
    const integerAmount = toInteger(amount);
    return `${label}::${integerAmount >= 0 ? '+' : ''}${integerAmount}`;
  }

function hasEquipmentPurchaseEntries(items, rootDocument = document) {
    const cashbook = getField(rootDocument, 'cashbook');
    if (!cashbook) return false;
    const counts = new Map();
    for (const line of String(cashbook.value || '').split(/\r?\n/)) {
      counts.set(line, (counts.get(line) || 0) + 1);
    }
    const required = new Map();
    for (const item of items || []) {
      const price = Math.abs(toInteger(item && item.price));
      if (price <= 0) continue;
      const line = cashbookLine(item.name || '装備購入', -price);
      required.set(line, (required.get(line) || 0) + 1);
    }
    return required.size > 0 && Array.from(required).every(([line, count]) => (counts.get(line) || 0) >= count);
  }

function equipmentPurchaseBatchKey(items) {
    return (items || []).map(item => {
      const price = Math.abs(toInteger(item && item.price));
      return `${normalizeText(item && item.id) || normalizeText(item && item.name)}:${price}`;
    }).filter(entry => !entry.endsWith(':0')).sort().join('|');
  }

function hasCurrentPurchaseBatch(items, rootDocument = document) {
    if (getField(rootDocument, 'cashbook')) return hasEquipmentPurchaseEntries(items, rootDocument);
    const key = equipmentPurchaseBatchKey(items);
    return Boolean(key && CURRENT_PURCHASE_BATCHES.get(rootDocument)?.has(key));
  }

function rememberCurrentPurchaseBatch(items, rootDocument = document) {
    if (getField(rootDocument, 'cashbook')) return;
    const key = equipmentPurchaseBatchKey(items);
    if (!key) return;
    if (!CURRENT_PURCHASE_BATCHES.has(rootDocument)) CURRENT_PURCHASE_BATCHES.set(rootDocument, new Set());
    CURRENT_PURCHASE_BATCHES.get(rootDocument).add(key);
  }

function appendEquipmentPurchaseToCashbookWithUndo(item, rootDocument = document, targetWindow = window) {
    const snapshot = captureCashbookSnapshot(rootDocument);
    const applied = appendEquipmentPurchaseToCashbook(item, rootDocument, targetWindow);
    if (applied && snapshot && canShowSheetUndo(rootDocument)) {
      const after = JSON.stringify(captureCashbookSnapshot(rootDocument));
      showUndoToast('購入を収支へ反映しました', () => {
        if (JSON.stringify(captureCashbookSnapshot(rootDocument)) !== after) { showToast('転記先が後から変更されています。現在の入力を保護しました。'); return false; }
        if (restoreCashbookSnapshot(snapshot, rootDocument, targetWindow)) showToast('収支反映を元に戻しました');
      });
    }
    return applied;
  }

function appendEquippedEquipmentPurchasesToCashbook(rootDocument = document, targetWindow = window, equipment = state.equipment) {
    const equipped = readEquippedEquipmentFromSheet(rootDocument, equipment);
    let count = 0;
    let total = 0;
    for (const item of equipped) {
      const price = Math.abs(toInteger(item && item.price));
      if (price <= 0 || hasCurrentPurchaseBatch([item], rootDocument)) continue;
      if (appendEquipmentPurchaseToCashbook(item, rootDocument, targetWindow)) {
        count += 1;
        total += price;
      }
    }
    return { count, total };
  }

function appendEquippedEquipmentPurchasesToCashbookWithUndo(rootDocument = document, targetWindow = window, equipment = state.equipment) {
    const equipped = readEquippedEquipmentFromSheet(rootDocument, equipment);
    if (hasCurrentPurchaseBatch(equipped, rootDocument)) {
      return { count: 0, total: 0, alreadyRecorded: true };
    }
    const snapshot = captureCashbookSnapshot(rootDocument);
    const result = appendEquippedEquipmentPurchasesToCashbook(rootDocument, targetWindow, equipment);
    if (result.count > 0) rememberCurrentPurchaseBatch(equipped, rootDocument);
    if (result.count > 0 && snapshot && canShowSheetUndo(rootDocument)) {
      const after = JSON.stringify(captureCashbookSnapshot(rootDocument));
      showUndoToast(`${result.count}件、合計${result.total}Gを収支へ反映しました`, () => {
        if (JSON.stringify(captureCashbookSnapshot(rootDocument)) !== after) { showToast('転記先が後から変更されています。現在の入力を保護しました。'); return false; }
        if (restoreCashbookSnapshot(snapshot, rootDocument, targetWindow)) showToast('収支反映を元に戻しました');
      });
    }
    return { ...result, alreadyRecorded: false };
  }

function appendInventoryItemPurchaseToCashbook(item, rootDocument = document, targetWindow = window) {
    const price = inventoryNumberValue(item && item.price);
    if (!item || price <= 0) return false;
    const applied = appendCashbookEntry(item.name || 'アイテム購入', -price, rootDocument, targetWindow);
    if (applied) rememberCurrentPurchaseBatch([item], rootDocument);
    return applied;
  }
