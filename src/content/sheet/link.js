'use strict';


function collectLinkGroups(items) {
    const groups = new Map();
    for (const item of items || []) {
      const link = linkInfo(item);
      const tag = normalizeText(link.tag);
      if (!tag) continue;
      if (!groups.has(tag)) {
        groups.set(tag, {
          tag,
          count: 0,
          threshold: 0,
          effect: '',
          items: []
        });
      }
      const group = groups.get(tag);
      group.count += 1;
      group.items.push(item);
      const threshold = toNonNegativeInteger(link.threshold);
      if (threshold > 0 && (group.threshold === 0 || threshold < group.threshold)) {
        group.threshold = threshold;
      }
      if (!normalizeText(group.effect) && normalizeText(link.effect)) {
        group.effect = String(link.effect);
      }
    }
    return Array.from(groups.values());
  }

function activeLinkEffectsForItems(items) {
    return collectLinkGroups(items)
      .filter(group => group.threshold > 0 && group.count >= group.threshold && normalizeText(group.effect));
  }

function composeLinkSummaryLines(items) {
    const activeGroups = activeLinkEffectsForItems(items);
    const lines = [];
    for (const group of activeGroups) {
      lines.push(`リンクアイテム: ${group.tag}（${group.count}/${group.threshold}）`);
      lines.push(`効果: ${group.effect}`);
      const names = group.items.map(item => normalizeText(item.name)).filter(Boolean);
      if (names.length > 0) lines.push(`構成: ${names.join('、')}`);
    }
    return lines;
  }

function findTotalNoteField(rootDocument = document) {
    for (const fieldName of TOTAL_NOTE_FIELD_CANDIDATES) {
      const field = getField(rootDocument, fieldName);
      if (field) return field;
    }
    return null;
  }



const LINK_EFFECT_BLOCK_START = '【データパレット:リンク効果】';

const LINK_EFFECT_BLOCK_END = '【/データパレット:リンク効果】';

function replaceManagedTextBlock(field, startMarker, endMarker, text) {
    if (!field || !normalizeText(text)) return false;
    const current = String(field.value || '');
    const start = current.indexOf(startMarker);
    if (start >= 0) {
      const end = current.indexOf(endMarker, start);
      if (end < 0) { showToast('リンク効果の終了目印が見つかりません。元の備考を保護しました。'); return false; }
      return setElementValue(field, `${current.slice(0, start)}${text}${current.slice(end + endMarker.length)}`);
    }
    return setElementValue(field, current ? `${current}${current.endsWith('\n') ? '' : '\n'}${text}` : text);
  }

function linkSummaryBlock(items) {
    const text = composeLinkSummaryLines(items).join('\n');
    if (!normalizeText(text)) return '';
    return `${LINK_EFFECT_BLOCK_START}\n${text}\n${LINK_EFFECT_BLOCK_END}`;
  }

function captureLinkSummarySnapshot(rootDocument = document) {
    const field = findTotalNoteField(rootDocument);
    return field ? { field, value: String(field.value || '') } : null;
  }

function restoreLinkSummarySnapshot(snapshot) {
    return Boolean(snapshot && snapshot.field && setElementValue(snapshot.field, snapshot.value));
  }

function appendLinkSummaryToSheet(items, rootDocument = document, targetWindow = window) {
    const text = linkSummaryBlock(items);
    if (!normalizeText(text)) return false;
    const field = findTotalNoteField(rootDocument);
    if (field) return replaceManagedTextBlock(field, LINK_EFFECT_BLOCK_START, LINK_EFFECT_BLOCK_END, text);
    if (isHokanjoSheet(rootDocument)) {
      const target = hokanjoInventoryTargets(rootDocument).find(entry => {
        const name = getFieldAt(rootDocument, 'item_name[]', entry.index);
        return name && normalizeText(name.value) === 'リンクアイテム効果' && String(getFieldAt(rootDocument, 'item_memo[]', entry.index)?.value || '').includes(LINK_EFFECT_BLOCK_START);
      }) || ensureHokanjoInventoryTarget(rootDocument, targetWindow);
      if (!target) return false;
      let wrote = false;
      wrote = setHokanjoInventoryField(rootDocument, target, 'item_name[]', 'リンクアイテム効果') || wrote;
      wrote = setHokanjoInventoryField(rootDocument, target, 'item_weight[]', '0') || wrote;
      wrote = setHokanjoInventoryField(rootDocument, target, 'item_price[]', '') || wrote;
      wrote = setHokanjoInventoryField(rootDocument, target, 'item_memo[]', text) || wrote;
      if (wrote) callHokanjoInventoryCalculators(targetWindow);
      return wrote;
    }
    const itemsField = getField(rootDocument, 'items');
    if (!itemsField) return false;
    const line = composeInventoryItemLine({
      name: 'リンクアイテム効果',
      weight: 0,
      effect: text
    });
    const existingLines = String(itemsField.value || '').split(/\r?\n/)
      .filter(entry => !(entry.startsWith('リンクアイテム効果:') && entry.includes(LINK_EFFECT_BLOCK_START) && entry.includes(LINK_EFFECT_BLOCK_END)));
    const next = [...existingLines, line].join('\n');
    if (!setElementValue(itemsField, next)) return false;
    callWindowFunction(targetWindow, 'calcWeight');
    return true;
  }

function appendLinkSummaryToSheetWithUndo(items, rootDocument = document, targetWindow = window) {
    const snapshot = captureLinkSummarySnapshot(rootDocument);
    if (!snapshot && canShowSheetUndo(rootDocument)) return performSheetActionWithUndo('リンク効果を所持品へ転記しました', () => appendLinkSummaryToSheet(items, rootDocument, targetWindow), rootDocument, targetWindow);
    const applied = appendLinkSummaryToSheet(items, rootDocument, targetWindow);
    if (applied && snapshot && canShowSheetUndo(rootDocument)) {
      const after = JSON.stringify(captureLinkSummarySnapshot(rootDocument));
      showUndoToast('リンク効果を備考へ転記しました', () => {
        if (JSON.stringify(captureLinkSummarySnapshot(rootDocument)) !== after) { showToast('転記先が後から変更されています。現在の入力を保護しました。'); return false; }
        if (restoreLinkSummarySnapshot(snapshot)) showToast('リンク効果の転記を元に戻しました');
      });
    }
    return applied;
  }

function readEquippedEquipmentNames(rootDocument = document) {
    const names = [];
    if (isHokanjoSheet(rootDocument)) {
      for (const slot of SLOT_ORDER) {
        const def = hokanjoSlotDef(slot);
        if (!def) continue;
        const value = normalizeText(getField(rootDocument, `${def.prefix}_name`)?.value);
        if (value) names.push(value);
      }
      return names;
    }
    for (const slot of SLOT_ORDER) {
      const def = SLOT_DEFS[slot];
      if (!def) continue;
      const value = normalizeText(getField(rootDocument, `${def.prefix}Name`)?.value);
      if (value) names.push(value);
    }
    return names;
  }

function readEquippedEquipmentSlots(rootDocument = document) {
    const entries = [];
    if (isHokanjoSheet(rootDocument)) {
      for (const slot of SLOT_ORDER) {
        const def = hokanjoSlotDef(slot);
        const name = normalizeText(def && getField(rootDocument, `${def.prefix}_name`)?.value);
        if (name) entries.push({ slot, name });
      }
      return entries;
    }
    for (const slot of SLOT_ORDER) {
      const def = SLOT_DEFS[slot];
      const name = normalizeText(def && getField(rootDocument, `${def.prefix}Name`)?.value);
      if (name) entries.push({ slot, name });
    }
    return entries;
  }

function matchEquippedEquipmentFromSheet(rootDocument = document, equipment = state.equipment) {
    const byName = new Map();
    for (const item of equipment || []) {
      const name = normalizeText(item.name);
      if (!name) continue;
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(item);
    }
    const matched = [];
    const ambiguous = [];
    const missing = [];
    for (const entry of readEquippedEquipmentSlots(rootDocument)) {
      const candidates = (byName.get(entry.name) || []).filter(item => isCompatible(item, entry.slot));
      if (candidates.length === 1) {
        matched.push(candidates[0]);
      } else if (candidates.length > 1) {
        ambiguous.push({ ...entry, candidates: candidates.map(item => item.id) });
      } else {
        missing.push(entry);
      }
    }
    return { equipment: matched, ambiguous, missing };
  }

function readEquippedEquipmentFromSheet(rootDocument = document, equipment = state.equipment) {
    return matchEquippedEquipmentFromSheet(rootDocument, equipment).equipment;
  }
