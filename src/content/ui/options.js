'use strict';


function addSkillSourceOption(map, value, label) {
    const normalized = normalizeText(value);
    if (!map.has(normalized)) {
      map.set(normalized, label || skillSourceLabel(normalized) || 'なし');
    }
  }

function getSkillSourceOptions(rootDocument = document) {
    const options = new Map();
    const advancedOptions = new Map();
    const addOption = (value, label) => {
      const normalized = normalizeText(value);
      const target = SKILL_CLASS_SOURCES.includes(normalized) ? advancedOptions : options;
      addSkillSourceOption(target, value, label);
    };
    for (const value of SKILL_SOURCE_FIXED) {
      addOption(value, SKILL_SOURCE_LABELS[value]);
    }

    rootDocument.querySelectorAll('select[name^="skill"][name$="Type"] option').forEach(option => {
      addOption(option.value, option.textContent);
    });
    rootDocument.querySelectorAll('select[name$="Class"] option, select[name="classMainLv1"] option, select[name="classSupportLv1"] option').forEach(option => {
      const value = normalizeText(option.value);
      if (!value || ['fate', 'free', 'title'].includes(value)) return;
      addOption(value, option.textContent || value);
    });
    rootDocument.querySelectorAll('select[name^="skill"][name$="Type"]').forEach(select => {
      addOption(select.value, skillSourceLabel(select.value));
    });
    for (const skill of state.skills) {
      addOption(skill.source, skillSourceLabel(skill.source));
    }
    for (const className of SKILL_CLASS_SOURCES) {
      addSkillSourceOption(advancedOptions, className, className);
    }

    return [...options, ...advancedOptions].map(([value, label]) => ({ value, label }));
  }

function getSkillSourceInputOptions(rootDocument = document) {
    return uniqueValues(getSkillSourceOptions(rootDocument)
      .filter(option => normalizeText(option.value))
      .map(option => skillSourceInputValue(option.value)));
  }

function getSkillRaceOptions() {
    const values = new Set(SKILL_RACES);
    for (const item of state.skills) {
      const value = normalizeText(item.raceName);
      if (value) values.add(value);
    }
    return Array.from(values);
  }

function createSlotSelect(value) {
    const select = createElement('select', 'ytar2e-select');
    for (const target of SEARCH_TARGETS) {
      const option = document.createElement('option');
      option.value = target.value;
      option.textContent = target.label || slotLabel(target.value);
      option.selected = target.value === value;
      select.appendChild(option);
    }
    return select;
  }

function createSelectFromOptions(options, value, name) {
    const select = createElement('select', 'ytar2e-select');
    if (name) select.name = name;
    for (const optionDef of options) {
      const optionValue = typeof optionDef === 'object' ? optionDef.value : optionDef;
      const optionLabel = typeof optionDef === 'object' ? optionDef.label : optionDef;
      const option = document.createElement('option');
      option.value = optionValue;
      option.textContent = optionLabel;
      option.selected = optionValue === value;
      select.appendChild(option);
    }
    return select;
  }

function inputPresetOptions(presets, placeholder) {
    return [
      { value: '', label: placeholder },
      ...presets.map(preset => ({ value: preset.value, label: preset.label }))
    ];
  }

function findInputPreset(presets, value) {
    return presets.find(preset => preset.value === value) || null;
  }

function createInputPresetSelect(presets, name, placeholder) {
    return createSelectFromOptions(inputPresetOptions(presets, placeholder), '', name);
  }

function appendInputPresetApplyControl(parent, labelText, name, presets, onApply) {
    const select = createInputPresetSelect(presets, name, '選択して適用');
    select.addEventListener('change', () => {
      const preset = findInputPreset(presets, select.value);
      if (preset) {
        onApply(preset);
        select.value = '';
      }
    });
    return appendControl(parent, labelText, select);
  }

function applyPresetFieldsToDraft(draft, fields) {
    for (const [key, value] of Object.entries(fields || {})) {
      if (value === undefined) continue;
      if (key === 'link') {
        draft.link = {
          ...(draft.link || {}),
          ...clone(value)
        };
      } else {
        draft[key] = Array.isArray(value) || (value && typeof value === 'object') ? clone(value) : value;
      }
    }
    return draft;
  }

function applyEquipmentInputPresetToDraft(draft, preset) {
    return applyPresetFieldsToDraft(draft, preset && preset.fields);
  }

function applySkillInputPresetToDraft(draft, preset) {
    return applyPresetFieldsToDraft(draft, preset && preset.fields);
  }

function dispatchControlEvents(control) {
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }

function setFormControlValue(form, name, value) {
    const control = form.elements[name];
    if (!control || typeof control.value === 'undefined') return false;
    control.value = value == null ? '' : String(value);
    dispatchControlEvents(control);
    return true;
  }

function setEquipmentFormSlots(form, slots) {
    const values = new Set((Array.isArray(slots) ? slots : []).filter(slot => SLOT_DEFS[slot]));
    if (values.size === 0) return false;
    const inputs = Array.from(form.querySelectorAll('[name="slots"]'));
    if (inputs.length === 0) return false;
    for (const input of inputs) {
      input.checked = values.has(input.value);
      dispatchControlEvents(input);
    }
    const checked = inputs.find(input => input.checked);
    if (checked) normalizeSlotChecks(checked.closest('.ytar2e-checks') || form, checked);
    return true;
  }

function applyEquipmentInputPresetToForm(form, preset) {
    const fields = preset && preset.fields ? preset.fields : {};
    if (Array.isArray(fields.slots)) setEquipmentFormSlots(form, fields.slots);
    const fieldNames = [
      'name',
      'region',
      EQUIPMENT_LEVEL_FIELD,
      ...NUMERIC_FIELDS,
      'range',
      'type',
      'usage',
      'classRestriction'
    ];
    for (const name of fieldNames) {
      if (Object.prototype.hasOwnProperty.call(fields, name)) {
        setFormControlValue(form, name, fields[name]);
      }
    }
    if (Object.prototype.hasOwnProperty.call(fields, 'magicItem') && form.elements.magicItem) {
      form.elements.magicItem.checked = normalizeBoolean(fields.magicItem);
      dispatchControlEvents(form.elements.magicItem);
    }
    if (Object.prototype.hasOwnProperty.call(fields, 'description')
      || Object.prototype.hasOwnProperty.call(fields, 'note')
      || Object.prototype.hasOwnProperty.call(fields, 'effectMemo')) {
      const description = fields.description != null
        ? fields.description
        : equipmentDescription(fields);
      setFormControlValue(form, 'description', description);
    }
    if (fields.link && typeof fields.link === 'object') {
      if (Object.prototype.hasOwnProperty.call(fields.link, 'tag')) setFormControlValue(form, 'linkTag', fields.link.tag);
      if (Object.prototype.hasOwnProperty.call(fields.link, 'threshold')) setFormControlValue(form, 'linkThreshold', fields.link.threshold);
      if (Object.prototype.hasOwnProperty.call(fields.link, 'effect')) setFormControlValue(form, 'linkEffect', fields.link.effect);
      const linkDetails = form.querySelector('[data-ytar2e-link-fields="equipment"]');
      if (linkDetails) linkDetails.open = true;
    }
  }

function applySkillInputPresetToForm(form, preset) {
    const fields = preset && preset.fields ? preset.fields : {};
    const markerFields = new Set(['roll', 'target', 'range', 'reqd', 'category']);
    for (const name of ['name', 'slMax', 'timing', 'roll', 'target', 'range', 'cost', 'reqd', 'source', 'raceName', 'category', 'effect']) {
      if (!Object.prototype.hasOwnProperty.call(fields, name)) continue;
      const value = name === 'source'
        ? skillSourceInputValue(fields[name])
        : markerFields.has(name) ? skillFormValue(fields[name]) : fields[name];
      setFormControlValue(form, name, value);
    }
  }
