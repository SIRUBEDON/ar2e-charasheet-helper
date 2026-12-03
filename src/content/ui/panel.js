'use strict';


function renderPanel() {
    if (document.getElementById('ytar2e-panel')) return;

    const toggle = createElement('button', '', 'データパレット');
    toggle.id = 'ytar2e-toggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-label', 'データパレットを開く');
    toggle.setAttribute('aria-controls', 'ytar2e-panel');
    toggle.addEventListener('click', () => setPanelOpen(true));
    document.body.appendChild(toggle);

    const panel = createElement('aside');
    panel.id = 'ytar2e-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'AR2E データパレット');
    applyStoredPanelWidth(panel);

    const collapse = createElement('button', 'ytar2e-collapse-toggle', '◀');
    collapse.type = 'button';
    collapse.title = '折りたたむ';
    collapse.setAttribute('aria-label', 'データパレットを折りたたむ');
    collapse.addEventListener('click', () => setPanelOpen(state.panelCollapsed));
    panel.appendChild(collapse);

    const resizeHandle = createElement('div', 'ytar2e-resize-handle');
    resizeHandle.title = 'ドラッグまたは左右キーで幅を変更';
    resizeHandle.tabIndex = 0;
    resizeHandle.setAttribute('role', 'separator');
    resizeHandle.setAttribute('aria-orientation', 'vertical');
    resizeHandle.setAttribute('aria-label', 'パネルの幅');
    resizeHandle.setAttribute('aria-valuemin', '360');
    resizeHandle.setAttribute('aria-valuemax', String(document.documentElement.clientWidth - 24));
    panel.appendChild(resizeHandle);
    attachPanelResize(panel, resizeHandle);

    const header = createElement('div', 'ytar2e-header');
    const titleWrap = createElement('div', 'ytar2e-brand');
    const mark = createElement('span', 'ytar2e-brand-mark');
    mark.appendChild(createIcon('layers'));
    const title = createElement('h2', 'ytar2e-title', 'データパレット');
    const subtitle = createElement('div', 'ytar2e-subtitle', 'AR2E 装備・スキル・アイテム');
    const titleText = createElement('div', 'ytar2e-brand-text');
    titleText.appendChild(title);
    titleText.appendChild(subtitle);
    titleWrap.appendChild(mark);
    titleWrap.appendChild(titleText);

    const close = createElement('button', 'ytar2e-close');
    close.appendChild(createIcon('close'));
    close.type = 'button';
    close.title = '閉じる（Esc）';
    close.setAttribute('aria-label', 'データパレットを閉じる');
    close.addEventListener('click', () => setPanelOpen(false));
    header.appendChild(titleWrap);
    header.appendChild(close);
    panel.appendChild(header);

    const kindSwitch = createElement('div', 'ytar2e-kind-switch');
    kindSwitch.setAttribute('role', 'group');
    kindSwitch.setAttribute('aria-label', 'データの種類');
    const kindDefs = [
      ['equipment', '装備', 'shield'],
      ['skill', 'スキル', 'spark'],
      ['item', 'アイテム', 'bag']
    ];
    for (const [key, label, icon] of kindDefs) {
      const button = createElement('button', 'ytar2e-kind-button');
      button.appendChild(createIcon(icon));
      button.appendChild(createElement('span', 'ytar2e-kind-label', label));
      button.appendChild(createElement('span', 'ytar2e-kind-count'));
      button.type = 'button';
      button.dataset.kind = key;
      button.addEventListener('click', () => {
        state.activeKind = key;
        renderCurrentTab();
      });
      kindSwitch.appendChild(button);
    }
    panel.appendChild(kindSwitch);

    const tabs = createElement('div', 'ytar2e-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'パレットの表示');
    const tabDefs = [
      ['manage', '検索・編集'],
      ['json', 'データ管理']
    ];
    for (const [key, label] of tabDefs) {
      const tab = createElement('button', 'ytar2e-tab', label);
      tab.type = 'button';
      tab.dataset.tab = key;
      tab.id = `ytar2e-tab-${key}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'ytar2e-content');
      tab.addEventListener('click', () => {
        state.activeTab = key;
        renderCurrentTab();
      });
      tabs.appendChild(tab);
    }
    tabs.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const buttons = Array.from(tabs.querySelectorAll('[role=tab]'));
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      event.preventDefault(); buttons[next].click(); buttons[next].focus();
    });
    panel.appendChild(tabs);

    const content = createElement('div', 'ytar2e-content');
    content.id = 'ytar2e-content';
    content.setAttribute('role', 'tabpanel');
    panel.appendChild(content);

    document.body.appendChild(panel);
    resizeHandle.setAttribute('aria-valuenow', String(clampPanelWidth(readStoredPanelWidth() || 440)));
    state.els.panel = panel;
    state.els.toggle = toggle;
    state.els.collapse = collapse;
    state.els.kindSwitch = kindSwitch;
    state.els.tabs = tabs;
    state.els.content = content;
    attachDataFileDrop(panel);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.els.panel.contains(document.activeElement) && !event.defaultPrevented && !event.isComposing && !state.panelCollapsed && !state.popup) { event.preventDefault(); setPanelOpen(false); }
    });
    setPanelOpen(!state.panelCollapsed, { persist: false });
    renderCurrentTab();
  }

function setPanelOpen(open, options = {}) {
    const panel = state.els.panel;
    if (!panel) return;
    const wasOpen = !state.panelCollapsed;
    if (open && !wasOpen) state.returnFocus = document.activeElement;
    const focusWasInside = panel.contains(document.activeElement);
    panel.hidden = !open;
    panel.inert = !open;
    panel.setAttribute('aria-hidden', String(!open));
    panel.classList.toggle('ytar2e-open', open);
    state.panelCollapsed = !open;
    if (state.els.toggle) {
      state.els.toggle.hidden = open;
      state.els.toggle.setAttribute('aria-expanded', String(open));
    }
    if (state.els.collapse) {
      state.els.collapse.textContent = open ? '◀' : '▶';
      state.els.collapse.setAttribute('aria-label', open ? 'データパレットを折りたたむ' : 'データパレットを開く');
    }
    if (open && !wasOpen && options.focus !== false) requestAnimationFrame(() => {
      if (!state.panelCollapsed && (document.activeElement === state.returnFocus || document.activeElement === document.body)) (panel.querySelector('input[type="search"]') || panel.querySelector('button'))?.focus();
    });
    if (!open && focusWasInside) (state.returnFocus?.isConnected && state.returnFocus.focus ? state.returnFocus : state.els.toggle)?.focus();
    if (options.persist !== false) savePanelCollapsed(state.panelCollapsed);
  }

function clampPanelWidth(width) {
    const max = Math.max(240, document.documentElement.clientWidth - 24);
    return Math.max(Math.min(360, max), Math.min(Math.trunc(width), max));
  }

function readStoredPanelWidth() {
    return state.panelWidth || 0;
  }

function savePanelWidth(width) {
    state.panelWidth = clampPanelWidth(width);
    storageSet(PANEL_WIDTH_STORAGE_KEY, state.panelWidth).catch(handleBrowserSaveError);
  }

async function loadPanelCollapsed() {
    try {
      const stored = await storageGet(PANEL_COLLAPSED_STORAGE_KEY);
      state.panelCollapsed = stored == null ? true : Boolean(stored);
    } catch (_) {
      try {
        state.panelCollapsed = localStorage.getItem(PANEL_COLLAPSED_STORAGE_KEY) !== 'false';
      } catch (_) {
        state.panelCollapsed = true;
      }
    }
  }

function savePanelCollapsed(collapsed) {
    storageSet(PANEL_COLLAPSED_STORAGE_KEY, Boolean(collapsed)).catch(handleBrowserSaveError);
  }

function normalizeViewMode(value) {
    return VIEW_MODE_VALUES.includes(value) ? value : 'card';
  }

async function loadViewModes() {
    try {
      const stored = await storageGet(VIEW_MODES_STORAGE_KEY);
      if (stored && typeof stored === 'object') {
        state.editView = normalizeViewMode(stored.equipment);
        state.skillEditView = normalizeViewMode(stored.skill);
        state.itemEditView = normalizeViewMode(stored.item);
      }
    } catch (_) { /* Keep the default 'card' views. */ }
  }

function saveViewModes() {
    storageSet(VIEW_MODES_STORAGE_KEY, {
      equipment: state.editView,
      skill: state.skillEditView,
      item: state.itemEditView
    }).catch(handleBrowserSaveError);
  }

function applyPanelWidth(panel, width) {
    panel.style.setProperty('--ytar2e-panel-width', `${clampPanelWidth(width)}px`);
  }

function applyStoredPanelWidth(panel) {
    const width = readStoredPanelWidth();
    if (width) applyPanelWidth(panel, width);
  }

function attachPanelResize(panel, handle) {
    let resizing = false, moved = false, pointerId = null, startX = 0, startWidth = 0, lastWidth = 0;
    const apply = width => {
      lastWidth = clampPanelWidth(width);
      applyPanelWidth(panel, lastWidth);
      handle.setAttribute('aria-valuenow', String(lastWidth));
    };
    function stop(event) {
      if (!resizing || (event?.pointerId != null && pointerId != null && event.pointerId !== pointerId)) return;
      resizing = false;
      panel.classList.remove('ytar2e-resizing');
      document.body.classList.remove('ytar2e-panel-resizing');
      if (pointerId != null && handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
      for (const type of ['pointermove', 'mousemove']) window.removeEventListener(type, move);
      for (const type of ['pointerup', 'pointercancel', 'mouseup', 'blur']) window.removeEventListener(type, stop);
      handle.removeEventListener('lostpointercapture', stop);
      if (moved) savePanelWidth(lastWidth);
    }
    function move(event) {
      if (!resizing || (event.pointerId != null && event.pointerId !== pointerId)) return;
      if (!moved && Math.abs(event.clientX - startX) < 3) return;
      moved = true;
      event.preventDefault();
      apply(startWidth + startX - event.clientX);
    }
    function start(event) {
      if (event.button !== 0 || state.panelCollapsed || window.innerWidth <= 640 || resizing) return;
      resizing = true; moved = false;
      pointerId = event.pointerId ?? null;
      startX = event.clientX; startWidth = panel.getBoundingClientRect().width; lastWidth = startWidth;
      panel.classList.add('ytar2e-resizing');
      document.body.classList.add('ytar2e-panel-resizing');
      if (pointerId != null) handle.setPointerCapture?.(pointerId);
      event.preventDefault();
      window.addEventListener(pointerId == null ? 'mousemove' : 'pointermove', move);
      window.addEventListener(pointerId == null ? 'mouseup' : 'pointerup', stop);
      window.addEventListener('pointercancel', stop);
      window.addEventListener('blur', stop);
      handle.addEventListener('lostpointercapture', stop);
    }
    handle.addEventListener('PointerEvent' in window ? 'pointerdown' : 'mousedown', start);
    handle.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const width = panel.getBoundingClientRect().width;
      apply(event.key === 'Home' ? 360 : event.key === 'End' ? document.documentElement.clientWidth - 24 : width + (event.key === 'ArrowLeft' ? 16 : -16));
      savePanelWidth(lastWidth);
    });
  }

function captureBulkInputs(content) {
    const viewKey = content.dataset.viewKey;
    if (!viewKey) return;
    const values = {}, occurrences = {};
    for (const el of content.querySelectorAll('.ytar2e-bulk-add input, .ytar2e-bulk-add textarea, .ytar2e-bulk-add select, .ytar2e-json-paste textarea')) {
      if (!(el.name || el.id)) continue;
      const title = el.closest('form, details')?.querySelector('h3, summary')?.textContent || '';
      const base = `${title}:${el.name || el.id}:${el.type}`;
      const key = `${base}:${occurrences[base] = (occurrences[base] || 0) + 1}`;
      values[key] = { value: el.value, checked: el.checked };
    }
    state.viewInputs ||= {};
    state.viewInputs[viewKey] = values;
  }

function bulkInitialRowCount(kind) {
    const keys = Object.keys(state.viewInputs?.[`${kind}:manage`] || {}).filter(key => key.startsWith('まとめて追加:'));
    return Math.max(6, ...keys.map(key => Number(key.split(':').at(-1)) || 0));
  }

function renderCurrentTab(options = {}) {
    if (!state.els.content) return;
    if (!['manage', 'json'].includes(state.activeTab)) {
      state.activeTab = 'manage';
    }
    const content = state.els.content;
    captureBulkInputs(content);
    state.viewInputs ||= {};
    const viewKey = `${state.activeKind}:${state.activeTab}`;
    const active = content.contains(document.activeElement) ? document.activeElement : null;
    const editClicked = active?.tagName === 'BUTTON' && ['編集', '追加'].includes(active.textContent);
    const activeIdentity = active ? { name: active.name, id: active.id, type: active.type, index: Array.from(content.querySelectorAll('input,textarea,select')).filter(el => el.name === active.name && el.id === active.id && el.type === active.type).indexOf(active), start: active.selectionStart, end: active.selectionEnd } : null;
    state.viewDetails ||= {};
    const previousView = content.dataset.viewKey;
    const detailsKey = element => `${element.className}:${element.querySelector(':scope > summary')?.textContent.replace(/[（(:：].*$/, '').trim()}`;
    if (previousView) state.viewDetails[previousView] = Object.fromEntries(Array.from(content.querySelectorAll('details'), element => [detailsKey(element), element.open]));
    if (options.resetBulk) {
      const resetKind = options.resetBulk === true ? state.activeKind : options.resetBulk;
      const resetKey = `${resetKind}:manage`;
      for (const key of Object.keys(state.viewInputs[resetKey] || {})) if (/^(まとめて追加|JSON貼り付け):/.test(key)) delete state.viewInputs[resetKey][key];
      for (const key of Object.keys(state.viewDetails[resetKey] || {})) if (/:(まとめて追加|JSON貼り付け)$/.test(key)) state.viewDetails[resetKey][key] = false;
    }


    const sameView = content.dataset.viewKey === viewKey;
    const scrollTop = sameView ? content.scrollTop : 0;
    const scrollLeft = sameView ? content.scrollLeft : 0;
    if (state.els.kindSwitch) {
      for (const button of state.els.kindSwitch.querySelectorAll('.ytar2e-kind-button')) {
        button.classList.toggle('ytar2e-active', button.dataset.kind === state.activeKind);
        button.setAttribute('aria-pressed', String(button.dataset.kind === state.activeKind));
        const records = button.dataset.kind === 'skill' ? state.skills : button.dataset.kind === 'item' ? state.items : state.equipment;
        const countEl = button.querySelector('.ytar2e-kind-count');
        if (countEl) countEl.textContent = String(Array.isArray(records) ? records.length : 0);
      }
    }
    for (const tab of state.els.tabs.querySelectorAll('.ytar2e-tab')) {
      tab.classList.toggle('ytar2e-active', tab.dataset.tab === state.activeTab);
      tab.setAttribute('aria-selected', String(tab.dataset.tab === state.activeTab));
      tab.tabIndex = tab.dataset.tab === state.activeTab ? 0 : -1;
    }
    content.setAttribute('aria-labelledby', `ytar2e-tab-${state.activeTab}`);
    if (state.activeTab === 'manage') {
      renderEditTab();
    } else {
      renderJsonTab();
    }
    const savedInputs = state.viewInputs[viewKey] || {};
    const occurrences = {};
    for (const el of content.querySelectorAll('input, textarea, select')) {
      if (!(el.name || el.id)) continue;
      if (el.closest('form') && !el.closest('form').closest('.ytar2e-bulk-add')) continue;
      if (el.type === 'search' || el.name.startsWith('filter-') || !el.closest('.ytar2e-bulk-add, .ytar2e-json-paste')) continue;
      const scope = el.closest('form, details');
      const title = scope?.querySelector('h3, summary')?.textContent || '';
      const base = `${title}:${el.name || el.id}:${el.type}`;
      const key = `${base}:${occurrences[base] = (occurrences[base] || 0) + 1}`;
      const saved = savedInputs[key];
      if (saved) {
        el.value = saved.value;
        if (['checkbox', 'radio'].includes(el.type)) el.checked = saved.checked;
      }
      const remember = () => {
        state.viewInputs[viewKey] ||= {};
        state.viewInputs[viewKey][key] = { value: el.value, checked: el.checked };
      };
      el.addEventListener('input', remember);
      el.addEventListener('change', remember);
    }
    for (const details of content.querySelectorAll('details')) {
      const saved = state.viewDetails[viewKey]?.[detailsKey(details)];
      if (saved != null && !details.querySelector(':scope > summary')?.textContent.startsWith('現在所持品エディタ')) details.open = saved;
      if (editClicked && details.querySelector(':scope > summary')?.textContent === '現在装備・リンク装備') details.open = false;
    }
    content.dataset.viewKey = viewKey;
    content.scrollTop = scrollTop;
    content.scrollLeft = scrollLeft;
    if (editClicked) content.querySelector('.ytar2e-inline-form [name=name], form.ytar2e-card [name=name]')?.focus();
    if (sameView && activeIdentity && (activeIdentity.name || activeIdentity.id || activeIdentity.type === 'search')) {
      const target = Array.from(content.querySelectorAll('input,textarea,select')).filter(el => el.name === activeIdentity.name && el.id === activeIdentity.id && el.type === activeIdentity.type)[activeIdentity.index];
      if (target) { target.focus({ preventScroll: true }); if (activeIdentity.start != null && target.setSelectionRange && ['text', 'search', 'textarea'].includes(target.type)) target.setSelectionRange(activeIdentity.start, activeIdentity.end); }
    }
  }
