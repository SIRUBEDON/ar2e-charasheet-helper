'use strict';


function activeWarnings() {
    if (state.activeKind === 'skill') return state.skillWarnings;
    if (state.activeKind === 'item') return state.itemWarnings;
    return state.warnings;
  }

function normalizeWarningActions(actions) {
    if (!actions) return [];
    return (Array.isArray(actions) ? actions : [actions])
      .filter(action => action && normalizeText(action.label) && typeof action.handler === 'function');
  }

function addRuntimeWarning(id, message, actions) {
    const existingIndex = state.runtimeWarnings.findIndex(entry => entry.id === id);
    const warning = { id, message, actions: normalizeWarningActions(actions) };
    if (existingIndex >= 0) {
      state.runtimeWarnings.splice(existingIndex, 1, warning);
    } else {
      state.runtimeWarnings.push(warning);
    }
    if (state.els.content) renderCurrentTab();
  }

function clearRuntimeWarning(id) {
    const before = state.runtimeWarnings.length;
    state.runtimeWarnings = state.runtimeWarnings.filter(entry => entry.id !== id);
    if (state.els.content && state.runtimeWarnings.length !== before) renderCurrentTab();
  }

function handleBrowserSaveError(error) {
    const message = error && error.message ? error.message : String(error || 'unknown error');
    const actions = /context|invalidated/i.test(message) ? [{ label: 'ページを再読込', handler: () => window.location.reload() }] : [];
    addRuntimeWarning('browser-save', `ブラウザ保存に失敗しました: ${formatUserError(error)}`, actions);
  }

function renderRuntimeWarnings(container) {
    if (!state.runtimeWarnings.length) return;
    const box = createElement('div', 'ytar2e-status ytar2e-warning ytar2e-section');
    for (const warning of state.runtimeWarnings) {
      const row = createElement('div', 'ytar2e-warning-row');
      row.appendChild(createElement('span', '', warning.message));
      for (const action of warning.actions) {
        const button = createElement('button', 'ytar2e-button ytar2e-button-small', action.label);
        button.type = 'button';
        button.disabled = Boolean(state.pendingWarningActions?.has(warning.id));
        button.addEventListener('click', async () => {
          state.pendingWarningActions ||= new Set();
          if (state.pendingWarningActions.has(warning.id)) return;
          state.pendingWarningActions.add(warning.id);
          for (const sibling of row.querySelectorAll('button')) sibling.disabled = true;
          try { await action.handler(); }
          catch (error) { showToast(formatUserError(error)); }
          finally { state.pendingWarningActions.delete(warning.id); renderCurrentTab(); }
        });
        row.appendChild(button);
      }
      box.appendChild(row);
    }
    container.appendChild(box);
  }
