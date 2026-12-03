'use strict';


function hasNumericValue(value) {
    if (normalizeText(value) === '') return false;
    return Number.isFinite(Number(value));
  }

function skillFieldName(rowNumber, suffix) {
    return `skill${rowNumber}${suffix}`;
  }

function skillRowNumber(field) {
    const match = field && String(field.name || '').match(/^skill([0-9]+)Name$/);
    return match ? Number(match[1]) : 0;
  }

function getSkillRowNumbers(rootDocument = document) {
    const numbers = [];
    const seen = new Set();
    const fields = rootDocument.querySelectorAll('[name^="skill"][name$="Name"]');
    for (const field of fields) {
      const num = skillRowNumber(field);
      if (!num) continue;
      if (!seen.has(num)) {
        seen.add(num);
        numbers.push(num);
      }
    }
    numbers.sort((a, b) => a - b);
    return numbers;
  }

function findEmptySkillRowNumber(rootDocument = document) {
    return getSkillRowNumbers(rootDocument).find(num => {
      const field = getField(rootDocument, skillFieldName(num, 'Name'));
      return field && !normalizeText(field.value);
    }) || 0;
  }

function ensureSkillRow(rootDocument = document, targetWindow = window) {
    let rowNumber = findEmptySkillRowNumber(rootDocument);
    if (rowNumber) return rowNumber;

    if (callWindowFunction(targetWindow, 'addSkill')) {
      attachSkillSuggestionInputs(rootDocument, targetWindow);
      rowNumber = findEmptySkillRowNumber(rootDocument);
    }
    return rowNumber || 0;
  }

function ensureSelectOption(select, value, label) {
    if (!select || !select.options || normalizeText(value) === '') return;
    const exists = Array.from(select.options).some(option => option.value === value);
    if (exists) return;
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label || value;
    select.appendChild(option);
  }

function callSkillCalculators(targetWindow = window) {
    callWindowFunction(targetWindow, 'calcSkills');
    callWindowFunction(targetWindow, 'calcLvUpSkills');
  }

function hokanjoSkillFieldName(target, key) {
    if (!target || target.system !== 'hokanjo') return '';
    if (target.kind === 'main') {
      return {
        Name: 'm_cls_skill_name',
        LvSelect: 'mcls_skill_lv',
        LvHidden: 'V_mcls_skill_lv',
        Timing: 'm_cls_skill_timing',
        Roll: 'm_cls_skill_hantei',
        Target: 'm_cls_skill_taisho',
        Range: 'm_cls_skill_range',
        Cost: 'm_cls_skill_cost',
        Reqd: 'm_cls_skill_page',
        Note: 'm_cls_skill_memo',
        Source: 'm_cls_skill_shozoku'
      }[key] || '';
    }
    if (target.kind === 'race') {
      return {
        Name: 'shuzoku_skill_name',
        Timing: 'shuzoku_skill_timing',
        Roll: 'shuzoku_skill_hantei',
        Target: 'shuzoku_skill_taisho',
        Range: 'shuzoku_skill_range',
        Cost: 'shuzoku_skill_cost',
        Reqd: 'shuzoku_skill_page',
        Note: 'shuzoku_skill_memo',
        Source: 'shuzoku_skill_shozoku'
      }[key] || '';
    }
    const prefix = target.kind === 'ippanskill' ? 'ippanskill' : 'skill';
    return {
      Name: `${prefix}_name[]`,
      LvSelect: `S_${prefix}_lv[]`,
      LvHidden: `${prefix}_lv[]`,
      Timing: `${prefix}_timing[]`,
      Roll: `${prefix}_hantei[]`,
      Target: `${prefix}_taisho[]`,
      Range: `${prefix}_range[]`,
      Cost: `${prefix}_cost[]`,
      Reqd: `${prefix}_page[]`,
      Note: `${prefix}_memo[]`,
      Source: `${prefix}_shozoku[]`
    }[key] || '';
  }

function getHokanjoSkillField(rootDocument, target, key) {
    const fieldName = hokanjoSkillFieldName(target, key);
    if (!fieldName) return null;
    if (target.kind === 'main' || target.kind === 'race') {
      return getField(rootDocument, fieldName);
    }
    return getFieldAt(rootDocument, fieldName, target.index || 0);
  }

function setHokanjoSkillField(rootDocument, target, key, value) {
    const field = getHokanjoSkillField(rootDocument, target, key);
    return key === 'Cost' ? setSkillCostValue(field, value) : setElementValue(field, value);
  }

function setSkillCostValue(field, value) {
    const failures = state.sheetWriteFailures || 0;
    const wrote = setElementValue(field, value);
    if (!wrote && field && !Number.isFinite(Number(value))) {
      state.sheetWriteFailures = failures;
      const cleared = setElementValue(field, '');
      showToast(`コスト「${value}」は数字の欄に入らないため未入力です。`);
      return cleared;
    }
    return wrote;
  }

function readHokanjoSkillLevel(select, hidden) {
    const hiddenText = normalizeText(hidden && hidden.value);
    if (hiddenText && !['★', '☆', '○', '●'].includes(hiddenText)) {
      const hiddenNumber = toInteger(hiddenText);
      if (hiddenNumber > 0) return hiddenNumber;
    }
    if (!select) return 0;
    const option = select.options && select.options[select.selectedIndex];
    const optionText = normalizeText(option && option.textContent);
    const optionNumber = toInteger(optionText);
    return optionNumber > 0 ? optionNumber : 0;
  }

function setHokanjoSkillLevel(rootDocument, target, item, canOverwrite) {
    const select = getHokanjoSkillField(rootDocument, target, 'LvSelect');
    const hidden = getHokanjoSkillField(rootDocument, target, 'LvHidden');
    if (!select && !hidden) return false;
    if (!canOverwrite && readHokanjoSkillLevel(select, hidden) > 0) return false;

    const lv = skillAcquireLevel(item);
    const selectValue = lv <= 5 ? String(lv) : String(lv + 5);
    let wrote = false;
    if (select) {
      const hasValue = Array.from(select.options || []).some(option => option.value === selectValue);
      wrote = setElementValue(select, hasValue ? selectValue : '1') || wrote;
    }
    if (hidden) {
      wrote = setElementValue(hidden, String(lv)) || wrote;
    }
    return wrote;
  }

function hokanjoSkillSourceText(item) {
    if (!item) return '';
    if (item.source === 'race' && normalizeText(item.raceName)) return item.raceName;
    return skillSourceLabel(item.source);
  }

function callHokanjoSkillCalculators(target, targetWindow = window) {
    if (target && target.kind === 'ippanskill') {
      callWindowFunction(targetWindow, 'changeippanSkillLevel');
      callWindowFunction(targetWindow, 'calcEffectExp');
    } else {
      callWindowFunction(targetWindow, 'changeSkillLevel');
    }
    callWindowFunction(targetWindow, 'cE');
  }

function applySkillToHokanjoTarget(item, target, rootDocument = document, targetWindow = window) {
    if (!item || !target || target.system !== 'hokanjo') return false;
    const nameField = getHokanjoSkillField(rootDocument, target, 'Name');
    if (!nameField) return false;
    const wasEmpty = !normalizeText(nameField.value);
    let wrote = setElementValue(nameField, item.name);
    wrote = setHokanjoSkillLevel(rootDocument, target, item, wasEmpty) || wrote;

    const mappings = {
      Timing: item.timing,
      Roll: toHokanjoDash(item.roll),
      Target: toHokanjoDash(item.target),
      Range: toHokanjoDash(item.range),
      Cost: item.cost === 0 ? '-' : item.cost,
      Reqd: toHokanjoDash(item.reqd),
      Note: item.effect,
      Source: hokanjoSkillSourceText(item)
    };
    for (const [key, value] of Object.entries(mappings)) {
      wrote = setHokanjoSkillField(rootDocument, target, key, value) || wrote;
    }
    if (wrote) {
      callHokanjoSkillCalculators(target, targetWindow);
    }
    return wrote;
  }

function hokanjoSkillTargets(rootDocument, kind) {
    if (kind === 'main' || kind === 'race') {
      return getHokanjoSkillField(rootDocument, { system: 'hokanjo', kind }, 'Name')
        ? [{ system: 'hokanjo', kind }]
        : [];
    }
    const fieldName = hokanjoSkillFieldName({ system: 'hokanjo', kind }, 'Name');
    return getFields(rootDocument, fieldName).map((_, index) => ({ system: 'hokanjo', kind, index }));
  }

function findEmptyHokanjoSkillTarget(rootDocument, kind) {
    return hokanjoSkillTargets(rootDocument, kind).find(target => {
      const field = getHokanjoSkillField(rootDocument, target, 'Name');
      return field && !normalizeText(field.value);
    }) || null;
  }

function ensureHokanjoSkillTarget(item, rootDocument = document, targetWindow = window) {
    const kind = item && item.source === 'general' ? 'ippanskill' : 'skill';
    let target = findEmptyHokanjoSkillTarget(rootDocument, kind);
    if (target) return target;

    if (kind === 'ippanskill') {
      callWindowFunction(targetWindow, 'addLineippanSkill');
    } else {
      callWindowFunction(targetWindow, 'addLineSkill');
    }
    attachSkillSuggestionInputs(rootDocument);
    target = findEmptyHokanjoSkillTarget(rootDocument, kind);
    return target;
  }

function getSkillFieldForRow(rootDocument, rowNumber, suffix, targetNameField = null) {
    const fieldName = skillFieldName(rowNumber, suffix);
    if (!targetNameField) return getField(rootDocument, fieldName);
    if (suffix === 'Name') return targetNameField;

    const row = targetNameField.closest && targetNameField.closest('tbody, [data-skill-row]');
    if (row) return getField(row, fieldName);

    let parent = targetNameField.parentElement;
    const nameSelector = `[name="${escapeAttrName(skillFieldName(rowNumber, 'Name'))}"]`;
    const fieldSelector = `[name="${escapeAttrName(fieldName)}"]`;
    while (parent && parent !== rootDocument.documentElement) {
      if (typeof parent.querySelectorAll === 'function') {
        const names = Array.from(parent.querySelectorAll(nameSelector));
        const fields = Array.from(parent.querySelectorAll(fieldSelector));
        if (names.length === 1 && names[0] === targetNameField && fields.length === 1) {
          return fields[0];
        }
      }
      parent = parent.parentElement;
    }

    const names = getFields(rootDocument, skillFieldName(rowNumber, 'Name'));
    const fields = getFields(rootDocument, fieldName);
    const duplicateIndex = names.indexOf(targetNameField);
    return duplicateIndex >= 0 && names.length === fields.length ? fields[duplicateIndex] : null;
  }

function applySkillToRow(item, rowNumber, rootDocument = document, targetWindow = window, targetNameField = null) {
    if (rowNumber && typeof rowNumber === 'object' && rowNumber.system === 'hokanjo') {
      return applySkillToHokanjoTarget(item, rowNumber, rootDocument, targetWindow);
    }
    if (targetNameField) {
      if (targetNameField.isConnected === false) return false;
      rowNumber = skillRowNumber(targetNameField);
    }
    if (!item || !rowNumber) return false;
    // Sorting renumbers the site fields, so resolve the current row before firing any events.
    const fields = new Map(SKILL_FIELD_SUFFIXES.map(suffix => [
      suffix, getSkillFieldForRow(rootDocument, rowNumber, suffix, targetNameField)
    ]));
    if (!fields.get('Name')) return false;
    let wrote = false;
    wrote = setElementValue(fields.get('Name'), item.name) || wrote;

    const lvField = fields.get('Lv');
    if (lvField && !hasNumericValue(lvField.value)) {
      lvField.value = String(skillAcquireLevel(item));
      lvField.dispatchEvent(new Event('input', { bubbles: true }));
      lvField.dispatchEvent(new Event('change', { bubbles: true }));
      wrote = true;
    }

    const mappings = {
      Timing: item.timing,
      Roll: item.roll,
      Target: item.target,
      Range: item.range,
      Cost: item.cost,
      Reqd: item.reqd,
      Category: skillFormValue(item.category),
      Note: item.effect
    };
    for (const suffix of Object.keys(mappings)) {
      wrote = (suffix === 'Cost' ? setSkillCostValue(fields.get(suffix), mappings[suffix]) : setElementValue(fields.get(suffix), mappings[suffix])) || wrote;
    }

    const sourceField = fields.get('Type');
    if (sourceField) {
      ensureSelectOption(sourceField, item.source, skillSourceLabel(item.source));
      sourceField.value = item.source || '';
      sourceField.dispatchEvent(new Event('input', { bubbles: true }));
      sourceField.dispatchEvent(new Event('change', { bubbles: true }));
      wrote = true;
    }

    if (wrote) {
      callSkillCalculators(targetWindow);
    }
    return wrote;
  }

function applySkillToEmptyRow(item, rootDocument = document, targetWindow = window) {
    if (isHokanjoSheet(rootDocument)) {
      const target = ensureHokanjoSkillTarget(item, rootDocument, targetWindow);
      return target ? applySkillToHokanjoTarget(item, target, rootDocument, targetWindow) : false;
    }
    const rowNumber = ensureSkillRow(rootDocument, targetWindow);
    if (!rowNumber) return false;
    return applySkillToRow(item, rowNumber, rootDocument, targetWindow);
  }
