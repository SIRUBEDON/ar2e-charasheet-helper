'use strict';


function toHokanjoDash(value) {
    const text = normalizeText(value);
    return !text || text === '―' ? '-' : text;
  }

function equipmentDescription(item) {
    const note = normalizeText(item && item.note);
    const effect = normalizeText(item && item.effectMemo);
    if (note && effect && note !== effect) return `${note}\n${effect}`;
    return note || effect;
  }

function composeEquipmentNote(item) {
    const lines = [];
    const link = linkInfo(item);
    const description = equipmentDescription(item);
    if (description) lines.push(description);
    if (item && normalizeBoolean(item.magicItem)) lines.push('マジックアイテム');
    if (normalizeText(link.tag)) lines.push(`リンクアイテム: ${link.tag}`);
    if (toNonNegativeInteger(link.threshold) > 0) lines.push(`リンク必要数: ${toNonNegativeInteger(link.threshold)}`);
    if (normalizeText(link.effect)) lines.push(`リンク効果: ${link.effect}`);
    if (item && toInteger(item.price) > 0) lines.push(`価格: ${toInteger(item.price)}G`);
    return lines.join('\n');
  }

function composeHokanjoEquipmentMemo(item) {
    return composeEquipmentNote(item).split(/\n+/).filter(Boolean).join(' / ');
  }

function hokanjoSlotDef(slot) {
    return Object.hasOwn(HOKANJO_SLOT_DEFS, slot) ? HOKANJO_SLOT_DEFS[slot] : null;
  }

function getHokanjoHelperInput(slot, rootDocument = document) {
    return rootDocument.querySelector(`[data-ytar2e-hokanjo-slot="${escapeAttrName(slot)}"]`);
  }

function syncHokanjoSlotName(slot, rootDocument = document, targetWindow = window) {
    const def = hokanjoSlotDef(slot);
    if (!def) return false;
    callWindowFunction(targetWindow, 'chgItemName', [def.code]);
    const nameField = getField(rootDocument, `${def.prefix}_name`);
    const span = rootDocument.getElementById ? rootDocument.getElementById(`${def.prefix}_Item_name`) : null;
    if (span && nameField) span.textContent = nameField.value || '';
    const helper = getHokanjoHelperInput(slot, rootDocument);
    if (helper && nameField && helper.value !== nameField.value) {
      writeSheetProperty(helper, 'value', nameField.value || '');
    }
    return Boolean(nameField);
  }

function prepareHokanjoManualSlot(slot, rootDocument = document, targetWindow = window) {
    const def = hokanjoSlotDef(slot);
    if (!def) return false;
    setFieldChecked(rootDocument, `${def.prefix}_Auto_Select`, true);
    const select = getField(rootDocument, `${def.prefix}_id`);
    if (select) writeSheetProperty(select, 'value', '0');
    const hidden = getField(rootDocument, `V_${def.prefix}_id`);
    if (hidden) writeSheetProperty(hidden, 'value', '0');
    if (!callHokanjoInputMode(slot, rootDocument, targetWindow)) {
      const name = getField(rootDocument, `${def.prefix}_name`);
      if (name) writeSheetProperty(name, 'display', '');
      if (select) writeSheetProperty(select, 'display', 'none');
    }
    return true;
  }

function callHokanjoInputMode(slot, rootDocument, targetWindow) {
    const def = hokanjoSlotDef(slot);
    const fields = [`${def.prefix}_name`, `${def.prefix}_id`].map(name => getField(rootDocument, name)).filter(field => field?.style);
    const before = fields.map(field => field.style.display);
    const result = callWindowFunction(targetWindow, 'chgItemInput', [def.code]);
    fields.forEach((field, index) => recordSheetDisplayChange(field, before[index]));
    return result;
  }


function callHokanjoEquipmentCalculators(slot, rootDocument = document, targetWindow = window) {
    const def = hokanjoSlotDef(slot);
    if (def) callWindowFunction(targetWindow, 'chgItemName', [def.code]);
    callWindowFunction(targetWindow, 'chgBattle');
    callWindowFunction(targetWindow, 'chgPrice');
    callWindowFunction(targetWindow, 'chgWeight');
    callWindowFunction(targetWindow, 'cE');
    syncHokanjoSlotName(slot, rootDocument, targetWindow);
  }

function hokanjoEquipmentFieldValues(item, slot) {
    const def = hokanjoSlotDef(slot);
    if (!def || !item) return {};
    const values = {
      [`${def.prefix}_name`]: item.name,
      [`${def.prefix}_weight`]: item.weight,
      [`${def.prefix}_price`]: item.price,
      [`${def.prefix}_memo`]: composeHokanjoEquipmentMemo(item),
      [`${def.prefix}_type`]: item.type,
      [`${def.prefix}_lv`]: toNonNegativeInteger(item.equipLevel) > 0 ? toNonNegativeInteger(item.equipLevel) : '',
      [`${def.battlePrefix}1`]: item.acc,
      [`${def.battlePrefix}2`]: item.atk,
      [`${def.battlePrefix}3`]: item.eva,
      [`${def.battlePrefix}4`]: item.def,
      [`${def.battlePrefix}5`]: item.mdef,
      [`${def.battlePrefix}6`]: item.ini,
      [`${def.battlePrefix}7`]: item.move
    };
    if (def.hasRange) {
      values[`${def.prefix}_shatei`] = toHokanjoDash(item.range);
    }
    if (Object.prototype.hasOwnProperty.call(item, 'classRestriction')) {
      values[`${def.prefix}_only_cls`] = item.classRestriction;
    }
    return values;
  }

function applyHokanjoEquipmentToSlot(item, slot, rootDocument = document, targetWindow = window) {
    const def = hokanjoSlotDef(slot);
    if (!def || !item) return false;
    prepareHokanjoManualSlot(slot, rootDocument, targetWindow);

    let wrote = false;
    const values = hokanjoEquipmentFieldValues(item, slot);
    for (const [fieldName, value] of Object.entries(values)) {
      wrote = setFieldValue(rootDocument, fieldName, value) || wrote;
    }
    if (wrote) {
      callHokanjoEquipmentCalculators(slot, rootDocument, targetWindow);
    }
    return wrote;
  }

function clearHokanjoSlot(slot, rootDocument = document, targetWindow = window) {
    const def = hokanjoSlotDef(slot);
    if (!def) return false;
    const fields = [
      `${def.prefix}_name`,
      `${def.prefix}_weight`,
      `${def.prefix}_price`,
      `${def.prefix}_only_cls`,
      `${def.prefix}_memo`,
      `${def.prefix}_type`,
      `${def.prefix}_lv`,
      `${def.battlePrefix}1`,
      `${def.battlePrefix}2`,
      `${def.battlePrefix}3`,
      `${def.battlePrefix}4`,
      `${def.battlePrefix}5`,
      `${def.battlePrefix}6`,
      `${def.battlePrefix}7`
    ];
    if (def.hasRange) fields.push(`${def.prefix}_shatei`);

    let cleared = false;
    setFieldChecked(rootDocument, `${def.prefix}_Auto_Select`, false);
    const select = getField(rootDocument, `${def.prefix}_id`);
    if (select) {
      writeSheetProperty(select, 'value', '0');
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      cleared = true;
    }
    const hidden = getField(rootDocument, `V_${def.prefix}_id`);
    if (hidden) writeSheetProperty(hidden, 'value', '0');
    for (const field of fields) {
      cleared = setFieldValue(rootDocument, field, '') || cleared;
    }
    const helper = getHokanjoHelperInput(slot, rootDocument);
    if (helper) writeSheetProperty(helper, 'value', '');
    callHokanjoInputMode(slot, rootDocument, targetWindow);
    if (cleared) {
      callHokanjoEquipmentCalculators(slot, rootDocument, targetWindow);
    }
    return cleared;
  }

function clearSlot(slot, rootDocument = document, targetWindow = window) {
    if (isHokanjoSheet(rootDocument)) {
      return clearHokanjoSlot(slot, rootDocument, targetWindow);
    }
    const slotDef = Object.hasOwn(SLOT_DEFS, slot) ? SLOT_DEFS[slot] : null;
    if (!slotDef) return false;
    let cleared = false;
    for (const field of slotDef.fields) {
      cleared = setFieldValue(rootDocument, `${slotDef.prefix}${field}`, '') || cleared;
    }
    if (cleared) {
      callWindowFunction(targetWindow, 'calcBattle');
    }
    return cleared;
  }



function applyEquipmentToSlot(item, slot, rootDocument = document, targetWindow = window) {
    if (isHokanjoSheet(rootDocument)) {
      return applyHokanjoEquipmentToSlot(item, slot, rootDocument, targetWindow);
    }
    const slotDef = Object.hasOwn(SLOT_DEFS, slot) ? SLOT_DEFS[slot] : null;
    if (!slotDef || !item) return false;

    const mappings = {
      Name: item.name,
      Weight: item.weight,
      Acc: item.acc,
      Atk: item.atk,
      Eva: item.eva,
      Def: item.def,
      MDef: item.mdef,
      Ini: item.ini,
      Move: item.move,
      Range: item.range,
      Type: item.type,
      Usage: item.usage,
      Note: composeEquipmentNote(item)
    };

    let wrote = false;
    for (const field of slotDef.fields) {
      if (!Object.prototype.hasOwnProperty.call(mappings, field)) continue;
      wrote = setFieldValue(rootDocument, `${slotDef.prefix}${field}`, mappings[field]) || wrote;
    }

    if (wrote) {
      callWindowFunction(targetWindow, 'calcBattle');
    }
    return wrote;
  }

function canShowSheetUndo(rootDocument = document) {
    return rootDocument === document && document && document.body;
  }

function applyEquipmentToSlotWithUndo(item, slot, rootDocument = document, targetWindow = window) {
    return equipmentSheetActionWithUndo('転記しました', () => applyEquipmentToSlotWithWarning(item, slot, rootDocument, targetWindow), slot, rootDocument, targetWindow);
  }

function clearSlotWithUndo(slot, rootDocument = document, targetWindow = window) {
    return equipmentSheetActionWithUndo('消去しました', () => clearSlot(slot, rootDocument, targetWindow), slot, rootDocument, targetWindow);
  }

function equipmentSheetActionWithUndo(label, action, slot, rootDocument, targetWindow) {
    const { result, writes } = captureSheetWrites(action);
    if (result && canShowSheetUndo(rootDocument)) {
      showUndoToast(label, () => {
        if (!sheetWritesMatch(writes)) { showToast('転記先が後から変更されています。現在の入力を保護しました。'); return false; }
        restoreSheetWrites(writes);
        if (isHokanjoSheet(rootDocument)) callHokanjoEquipmentCalculators(slot, rootDocument, targetWindow);
        else callWindowFunction(targetWindow, 'calcBattle');
        showToast('元に戻しました');
      });
    }
    return result;
  }

function readNumericFieldValue(rootDocument, fieldNames) {
    for (const fieldName of fieldNames) {
      const field = getFields(rootDocument, fieldName).find(entry => !entry.closest?.('#ytar2e-panel'));
      if (!field) continue;
      const level = toInteger(field.value);
      if (level > 0) return level;
    }
    return 0;
  }

function detectCharacterLevel(rootDocument = document) {
    const exactLevel = readNumericFieldValue(rootDocument, [
      'level',
      'lv',
      'SL_level',
      'V_level',
      'now_level',
      'pcLevel',
      'pcLv',
      'characterLevel',
      'characterLv',
      'levelTotal',
      'lvTotal',
      'totalLevel',
      'totalLv',
      'classLevelTotal'
    ]);
    if (exactLevel > 0) return exactLevel;

    return 0;
  }

function getCurrentCharacterLevel(rootDocument = document) {
    const manual = Math.max(0, toInteger(state.characterLevelOverride));
    if (manual > 0) return manual;
    const detected = detectCharacterLevel(rootDocument);
    if (detected > 0) return detected;
    return Math.max(0, toInteger(state.characterLevelOverride));
  }

function shouldWarnEquipmentLevel(item, rootDocument = document) {
    const equipLevel = toNonNegativeInteger(item && item.equipLevel);
    const currentLevel = getCurrentCharacterLevel(rootDocument);
    return equipLevel > 0 && currentLevel > 0 && equipLevel > currentLevel;
  }

function applyEquipmentToSlotWithWarning(item, slot, rootDocument = document, targetWindow = window) {
    if (['HandR', 'HandL'].includes(slot) && normalizeText(item?.usage) === '両') {
      const other = slot === 'HandR' ? 'HandL' : 'HandR';
      const fieldName = isHokanjoSheet(rootDocument) ? `${HOKANJO_SLOT_DEFS[other].prefix}_name` : `${SLOT_DEFS[other].prefix}Name`;
      if (normalizeText(getField(rootDocument, fieldName)?.value) && targetWindow.confirm && !targetWindow.confirm('両手持ちの装備です。反対の手に装備が残っています。確認して転記しますか？')) return false;
    }
    if (shouldWarnEquipmentLevel(item, rootDocument)) {
      const equipLevel = toNonNegativeInteger(item.equipLevel);
      const currentLevel = getCurrentCharacterLevel(rootDocument);
      const ok = targetWindow.confirm
        ? targetWindow.confirm(`${item.name || '装備'}の装備Lvは${equipLevel}です。現在Lv${currentLevel}を超えていますが、転記しますか？`)
        : true;
      if (!ok) return false;
    }
    return applyEquipmentToSlot(item, slot, rootDocument, targetWindow);
  }
