'use strict';


function attachSuggestionInputs() {
    attachEquipmentSuggestionInputs();
    attachSkillSuggestionInputs();
    observeSkillRows();

    document.addEventListener('mousedown', event => {
      if (!state.popup) return;
      if (state.popup.el.contains(event.target) || event.target === state.popup.input) return;
      closeSuggestion();
    }, true);
    window.addEventListener('resize', () => {
      if (state.popup) positionSuggestion();
    });
    window.addEventListener('scroll', () => {
      if (state.popup) positionSuggestion();
    }, true);
  }

function ensureHokanjoEquipmentHelper(slot, rootDocument = document) {
    const def = hokanjoSlotDef(slot);
    if (!def) return null;
    const nameField = getField(rootDocument, `${def.prefix}_name`);
    if (!nameField) return null;
    const existing = getHokanjoHelperInput(slot, rootDocument);
    if (existing) return existing;

    const helper = rootDocument.createElement('input');
    helper.type = 'text';
    helper.className = 'ytar2e-hokanjo-name-helper';
    helper.dataset.ytar2eHokanjoSlot = slot;
    helper.placeholder = '候補検索';
    helper.autocomplete = 'off';
    helper.value = nameField.value || '';
    nameField.parentElement.insertBefore(helper, nameField);
    return helper;
  }

function attachHokanjoEquipmentSuggestionInputs(rootDocument = document) {
    for (const slot of SLOT_ORDER) {
      const helper = ensureHokanjoEquipmentHelper(slot, rootDocument);
      if (!helper || helper.dataset.ytar2eSuggestAttached) continue;
      helper.dataset.ytar2eSuggestAttached = '1';
      helper.addEventListener('focus', () => openEquipmentSuggestion(helper, slot));
      bindSuggestionRefresh(helper, () => openEquipmentSuggestion(helper, slot));
      helper.addEventListener('keydown', event => handleSuggestionKeydown(event));
      helper.addEventListener('blur', () => {
        setTimeout(() => {
          if (state.popup && state.popup.input === helper && document.activeElement !== helper && !state.popup.el.contains(document.activeElement)) closeSuggestion();
        }, 140);
      });
    }
  }

function attachEquipmentSuggestionInputs() {
    if (isHokanjoSheet(document)) {
      attachHokanjoEquipmentSuggestionInputs(document);
    }
    for (const slot of SLOT_ORDER) {
      const field = getField(document, `${SLOT_DEFS[slot].prefix}Name`);
      if (!field || field.dataset.ytar2eSuggestAttached) continue;
      field.dataset.ytar2eSuggestAttached = '1';
      field.autocomplete = 'off';
      field.addEventListener('focus', () => openEquipmentSuggestion(field, slot));
      bindSuggestionRefresh(field, () => openEquipmentSuggestion(field, slot));
      field.addEventListener('keydown', event => handleSuggestionKeydown(event));
      field.addEventListener('blur', () => {
        setTimeout(() => {
          if (state.popup && state.popup.input === field && document.activeElement !== field && !state.popup.el.contains(document.activeElement)) closeSuggestion();
        }, 140);
      });
    }
  }

function attachHokanjoSkillSuggestionInputs(rootDocument = document) {
    const specs = [
      { selector: '[name="m_cls_skill_name"]', kind: 'main', scalar: true },
      { selector: '[name="shuzoku_skill_name"]', kind: 'race', scalar: true },
      { selector: '[name="skill_name[]"]', kind: 'skill' },
      { selector: '[name="ippanskill_name[]"]', kind: 'ippanskill' }
    ];
    for (const spec of specs) {
      const fields = Array.from(rootDocument.querySelectorAll(spec.selector));
      fields.forEach((field, index) => {
        if (field.dataset.ytar2eSkillSuggestAttached) return;
        field.dataset.ytar2eSkillSuggestAttached = '1';
        field.autocomplete = 'off';
        const target = spec.scalar
          ? { system: 'hokanjo', kind: spec.kind }
          : { system: 'hokanjo', kind: spec.kind, index };
        field.addEventListener('focus', () => {
          const currentTarget = spec.scalar ? target : { ...target, index: Array.from(rootDocument.querySelectorAll(spec.selector)).indexOf(field) };
          openSkillSuggestion(field, currentTarget);
        });
        bindSuggestionRefresh(field, () => openSkillSuggestion(field, spec.scalar ? target : { ...target, index: Array.from(rootDocument.querySelectorAll(spec.selector)).indexOf(field) }));
        field.addEventListener('keydown', event => handleSuggestionKeydown(event));
        field.addEventListener('blur', () => {
          setTimeout(() => {
            if (state.popup && state.popup.input === field && document.activeElement !== field && !state.popup.el.contains(document.activeElement)) closeSuggestion();
          }, 140);
        });
      });
    }
  }

function attachSkillSuggestionInputs(rootDocument = document) {
    if (isHokanjoSheet(rootDocument)) {
      attachHokanjoSkillSuggestionInputs(rootDocument);
    }
    const fields = rootDocument.querySelectorAll('[name^="skill"][name$="Name"]');
    for (const field of fields) {
      if (!skillRowNumber(field) || field.dataset.ytar2eSkillSuggestAttached) continue;
      field.dataset.ytar2eSkillSuggestAttached = '1';
      field.autocomplete = 'off';
      field.addEventListener('focus', () => {
        const rowNumber = skillRowNumber(field);
        if (rowNumber) openSkillSuggestion(field, rowNumber);
        else closeSuggestion();
      });
      bindSuggestionRefresh(field, () => openSkillSuggestion(field, skillRowNumber(field)));
      field.addEventListener('keydown', event => handleSuggestionKeydown(event));
      field.addEventListener('blur', () => {
        setTimeout(() => {
          if (state.popup && state.popup.input === field && document.activeElement !== field && !state.popup.el.contains(document.activeElement)) closeSuggestion();
        }, 140);
      });
    }
  }

function observeSkillRows() {
    if (state.skillObserver || typeof MutationObserver === 'undefined') return;
    const selector = '[name^="skill"][name$="Name"], [name="skill_name[]"], [name="ippanskill_name[]"], [name="m_cls_skill_name"], [name="shuzoku_skill_name"]';
    state.skillObserver = new MutationObserver(records => {
      if (state.popup?.input?.isConnected === false) closeSuggestion();
      const changed = records.some(record => Array.from(record.addedNodes).some(node => node.nodeType === 1 && !node.closest?.('#ytar2e-panel, #ytar2e-suggest') && (node.matches?.(selector) || node.querySelector?.(selector))));
      if (changed) attachSkillSuggestionInputs();
    });
    state.skillObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

function openEquipmentSuggestion(input, slot) {
    openSuggestion(input, { kind: 'equipment', slot });
  }

function openSkillSuggestion(input, rowNumberOrTarget) {
    const context = { kind: 'skill' };
    if (rowNumberOrTarget && typeof rowNumberOrTarget === 'object') {
      context.skillTarget = rowNumberOrTarget;
    } else {
      context.rowNumber = rowNumberOrTarget;
    }
    openSuggestion(input, context);
  }

function openSuggestion(input, context) {
    let el = document.getElementById('ytar2e-suggest');
    if (!el) {
      el = createElement('div');
      el.id = 'ytar2e-suggest';
      el.setAttribute('role', 'listbox');
      document.body.appendChild(el);
    }
    input.setAttribute('aria-controls', 'ytar2e-suggest');
    input.setAttribute('aria-expanded', 'true');
    state.popup = {
      input,
      kind: context.kind,
      slot: context.slot || '',
      rowNumber: context.rowNumber || 0,
      skillTarget: context.skillTarget || null,
      el,
      index: 0,
      matches: []
    };
    refreshSuggestion();
  }

function refreshSuggestion() {
    if (!state.popup) return;
    const popup = state.popup;
    const isSkill = popup.kind === 'skill';
    const query = normalizeText(popup.input.value);
    popup.query = query;
    clearElement(popup.el);
    if (!query) {
      popup.matches = [];
      popup.index = -1;
      popup.el.style.display = 'none';
      popup.input.setAttribute('aria-expanded', 'false');
      return;
    }

    popup.el.style.display = 'block';
    const matches = (isSkill
      ? filterSkills(state.skills, query)
      : filterEquipment(state.equipment, query, popup.slot)
    );
    popup.matches = matches.slice(0, 12);
    if (matches.length > popup.matches.length) {
      popup.el.appendChild(createElement('div', 'ytar2e-suggest-meta', `候補${matches.length}件のうち先頭12件を表示。検索語を追加して絞り込めます。`));
    }
    popup.index = popup.matches.length ? Math.max(0, Math.min(popup.index, popup.matches.length - 1)) : -1;
    if (popup.index >= 0) popup.input.setAttribute('aria-activedescendant', `ytar2e-option-${popup.index}`);
    else popup.input.removeAttribute('aria-activedescendant');

    if (popup.matches.length === 0) {
      popup.el.appendChild(createElement('div', 'ytar2e-suggest-row', '候補がありません'));
      positionSuggestion();
      return;
    }

    popup.matches.forEach((item, index) => {
      const row = createElement('button', 'ytar2e-suggest-row');
      row.type = 'button';
      row.setAttribute('role', 'option');
      row.id = `ytar2e-option-${index}`;
      row.setAttribute('aria-selected', index === popup.index ? 'true' : 'false');
      row.classList.toggle('ytar2e-active', index === popup.index);
      row.addEventListener('mousedown', event => event.preventDefault());
      row.addEventListener('click', () => chooseSuggestion(index));

      const name = createElement('div', 'ytar2e-suggest-name');
      if (isSkill && normalizeText(item.timing)) name.appendChild(createBadge(item.timing, skillTimingTone(item.timing)));
      else if (!isSkill && shouldWarnEquipmentLevel(item)) name.appendChild(createBadge(`Lv${toNonNegativeInteger(item.equipLevel)}超過`, 'warn'));
      name.appendChild(createElement('span', 'ytar2e-suggest-title', item.name || '(名称未設定)'));
      const tag = createElement('div', 'ytar2e-suggest-meta', isSkill ? skillTag(item) : equipmentTag(item));
      const meta = createElement('div', 'ytar2e-suggest-meta', isSkill ? skillMeta(item) : equipmentMeta(item));
      const descriptionText = isSkill ? normalizeText(item.effect) : equipmentDescription(item);
      const description = createElement(
        'div',
        'ytar2e-suggest-description',
        descriptionText ? `${isSkill ? '効果' : '説明・効果'}: ${descriptionText}` : ''
      );
      row.appendChild(name);
      if (tag.textContent) row.appendChild(tag);
      if (meta.textContent) row.appendChild(meta);
      if (description.textContent) row.appendChild(description);
      popup.el.appendChild(row);
    });
    const hint = createElement('div', 'ytar2e-suggest-hint', '↑↓ 選択　Enter 転記　Esc 閉じる');
    hint.setAttribute('aria-hidden', 'true');
    popup.el.appendChild(hint);
    positionSuggestion();
  }

function attachSlotResetButtons() {
    if (isHokanjoSheet(document)) {
      attachHokanjoSlotResetButtons(document);
    }
    for (const slot of SLOT_ORDER) {
      const field = getField(document, `${SLOT_DEFS[slot].prefix}Name`);
      if (!field || field.dataset.ytar2eResetAttached) continue;
      field.dataset.ytar2eResetAttached = '1';
      const host = ensureResetHost(field);
      if (!host) continue;
      const button = createElement('button', 'ytar2e-slot-reset', '消');
      button.type = 'button';
      button.title = `${slotLabel(slot)}の装備入力をリセット（Alt+Delete）`;
      button.tabIndex = 0;
      button.setAttribute('aria-keyshortcuts', 'Alt+Delete');
      button.setAttribute('aria-label', `${slotLabel(slot)}の装備入力をリセット`);
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        clearSlotWithUndo(slot);
        closeSuggestion();
      });
      const nameInput = field;
      nameInput.setAttribute('aria-keyshortcuts', 'Alt+Delete');
      nameInput.addEventListener('keydown', event => { if (event.altKey && event.key === 'Delete') { event.preventDefault(); clearSlotWithUndo(slot, document, window); closeSuggestion(); } });
      nameInput.insertAdjacentElement('afterend', button);
    }
  }

function attachHokanjoSlotResetButtons(rootDocument = document) {
    for (const slot of SLOT_ORDER) {
      const helper = ensureHokanjoEquipmentHelper(slot, rootDocument);
      if (!helper || helper.dataset.ytar2eResetAttached) continue;
      helper.dataset.ytar2eResetAttached = '1';
      const host = ensureResetHost(helper);
      if (!host) continue;
      const button = createElement('button', 'ytar2e-slot-reset', '消');
      button.type = 'button';
      button.title = `${slotLabel(slot)}の装備入力をリセット（Alt+Delete）`;
      button.tabIndex = 0;
      button.setAttribute('aria-keyshortcuts', 'Alt+Delete');
      button.setAttribute('aria-label', `${slotLabel(slot)}の装備入力をリセット`);
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        clearSlotWithUndo(slot, rootDocument, window);
        closeSuggestion();
      });
      const nameInput = helper;
      nameInput.setAttribute('aria-keyshortcuts', 'Alt+Delete');
      nameInput.addEventListener('keydown', event => { if (event.altKey && event.key === 'Delete') { event.preventDefault(); clearSlotWithUndo(slot, rootDocument, window); closeSuggestion(); } });
      nameInput.insertAdjacentElement('afterend', button);
    }
  }

function ensureResetHost(field) {
    const parent = field.parentElement;
    if (!parent) return null;
    return parent;
  }

function attachSheetDatalists() {
    ensureDatalist('ytar2e-sheet-type-options', TYPE_OPTIONS);
    ensureDatalist('ytar2e-sheet-usage-options', USAGE_OPTIONS);
    ensureDatalist('ytar2e-sheet-skill-timing', SKILL_TIMINGS);
    ensureDatalist('ytar2e-sheet-skill-roll', SKILL_ROLLS);
    ensureDatalist('ytar2e-sheet-skill-target', SKILL_TARGETS);
    ensureDatalist('ytar2e-sheet-skill-range', SKILL_RANGES);
    ensureDatalist('ytar2e-sheet-skill-reqd', SKILL_REQDS);
    ensureDatalist('ytar2e-sheet-skill-category', SKILL_CATEGORIES.filter(Boolean));
    for (const slot of SLOT_ORDER) {
      const typeField = getField(document, `${SLOT_DEFS[slot].prefix}Type`);
      if (typeField && !typeField.getAttribute('list')) {
        typeField.setAttribute('list', 'ytar2e-sheet-type-options');
      }
      const usageField = getField(document, `${SLOT_DEFS[slot].prefix}Usage`);
      if (usageField && !usageField.getAttribute('list')) {
        usageField.setAttribute('list', 'ytar2e-sheet-usage-options');
      }
    }
    if (isHokanjoSheet(document)) {
      for (const slot of SLOT_ORDER) {
        const def = hokanjoSlotDef(slot);
        const typeField = def && getField(document, `${def.prefix}_type`);
        if (typeField && !typeField.getAttribute('list')) {
          typeField.setAttribute('list', 'ytar2e-sheet-type-options');
        }
      }
      const hokanjoSkillFields = [
        ['skill_timing[]', 'ytar2e-sheet-skill-timing'],
        ['skill_hantei[]', 'ytar2e-sheet-skill-roll'],
        ['skill_taisho[]', 'ytar2e-sheet-skill-target'],
        ['skill_range[]', 'ytar2e-sheet-skill-range'],
        ['skill_page[]', 'ytar2e-sheet-skill-reqd'],
        ['ippanskill_timing[]', 'ytar2e-sheet-skill-timing'],
        ['ippanskill_hantei[]', 'ytar2e-sheet-skill-roll'],
        ['ippanskill_taisho[]', 'ytar2e-sheet-skill-target'],
        ['ippanskill_range[]', 'ytar2e-sheet-skill-range'],
        ['ippanskill_page[]', 'ytar2e-sheet-skill-reqd'],
        ['m_cls_skill_timing', 'ytar2e-sheet-skill-timing'],
        ['m_cls_skill_hantei', 'ytar2e-sheet-skill-roll'],
        ['m_cls_skill_taisho', 'ytar2e-sheet-skill-target'],
        ['m_cls_skill_range', 'ytar2e-sheet-skill-range'],
        ['m_cls_skill_page', 'ytar2e-sheet-skill-reqd'],
        ['shuzoku_skill_timing', 'ytar2e-sheet-skill-timing'],
        ['shuzoku_skill_hantei', 'ytar2e-sheet-skill-roll'],
        ['shuzoku_skill_taisho', 'ytar2e-sheet-skill-target'],
        ['shuzoku_skill_range', 'ytar2e-sheet-skill-range'],
        ['shuzoku_skill_page', 'ytar2e-sheet-skill-reqd']
      ];
      for (const [fieldName, listId] of hokanjoSkillFields) {
        getFields(document, fieldName).forEach(field => {
          if (!field.getAttribute('list')) field.setAttribute('list', listId);
        });
      }
    }
  }

function positionSuggestion() {
    if (!state.popup) return;
    const rect = state.popup.input.getBoundingClientRect(), el = state.popup.el;
    const gap = 4, viewportWidth = document.documentElement.clientWidth, viewportHeight = window.visualViewport?.height || window.innerHeight;
    const width = Math.min(Math.max(260, rect.width), viewportWidth - 16);
    el.style.width = `${width}px`; el.style.minWidth = '0';
    el.style.left = `${Math.max(8, Math.min(rect.left, viewportWidth - width - 8))}px`;
    const below = Math.max(0, viewportHeight - rect.bottom - gap - 8), above = Math.max(0, rect.top - gap - 8);
    const openAbove = below < Math.min(el.scrollHeight || 320, 160) && above > below;
    el.style.maxHeight = `${Math.min(320, openAbove ? above : below)}px`;
    const height = Math.min(el.scrollHeight, openAbove ? above : below, 320);
    el.style.top = `${openAbove ? Math.max(8, rect.top - gap - height) : rect.bottom + gap}px`;
    const active = el.querySelector('.ytar2e-active');
    active?.scrollIntoView({ block: 'nearest' });
  }

function handleSuggestionKeydown(event) {
    if (!state.popup || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveSuggestion(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveSuggestion(-1);
    } else if (event.key === 'Enter') {
      if (state.popup.index >= 0 && state.popup.matches.length > 0) {
        event.preventDefault();
        chooseSuggestion(state.popup.index);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      closeSuggestion();
    }
  }

function moveSuggestion(delta) {
    const popup = state.popup;
    if (!popup || popup.matches.length === 0) return;
    popup.index = popup.index < 0 ? (delta > 0 ? 0 : popup.matches.length - 1) : (popup.index + delta + popup.matches.length) % popup.matches.length;
    refreshSuggestion();
  }

function chooseSuggestion(index) {
    const popup = state.popup;
    if (!popup) return;
    const item = popup.matches[index];
    if (!item) return;
    if (popup.kind === 'skill') {
      if (popup.skillTarget && ['skill', 'ippanskill'].includes(popup.skillTarget.kind)) {
        const names = getFields(popup.input.ownerDocument, hokanjoSkillFieldName(popup.skillTarget, 'Name'));
        const currentIndex = names.indexOf(popup.input);
        if (currentIndex < 0) { closeSuggestion(); return; }
        popup.skillTarget = { ...popup.skillTarget, index: currentIndex };
      }
      const wrote = performSheetActionWithUndo('スキルを転記しました', () => popup.skillTarget
        ? applySkillToHokanjoTarget(item, popup.skillTarget)
        : applySkillToRow(item, popup.rowNumber, document, window, popup.input));
      if (wrote) {
        closeSuggestion();

      }
      return;
    }
    if (applyEquipmentToSlotWithUndo(item, popup.slot)) {
      closeSuggestion();
    }
  }

function closeSuggestion() {
    if (!state.popup) return;
    if (state.popup.input) { state.popup.input.setAttribute('aria-expanded', 'false'); state.popup.input.removeAttribute('aria-activedescendant'); }
    if (state.popup.el && state.popup.el.parentNode) {
      state.popup.el.parentNode.removeChild(state.popup.el);
    }
    state.popup = null;
  }

function bindSuggestionRefresh(field, open) {
  field.addEventListener('input', event => {
    if (event.isComposing) return;
    if ((!state.popup || state.popup.input !== field) && event.isTrusted) open(); else refreshSuggestion();
  });
  field.addEventListener('compositionend', () => { if (document.activeElement === field) open(); });
}
