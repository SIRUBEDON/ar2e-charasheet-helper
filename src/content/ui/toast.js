'use strict';


function trimToasts(host) {
    for (const actionable of [true, false]) {
      const waiting = Array.from(host.children).filter(toast => !toast.dataset.actionPending && Boolean(toast.querySelector('.ytar2e-toast-action')) === actionable);
      while (waiting.length > 3) waiting.shift().remove();
    }
  }

function showToast(message, actions = []) {
    let host = document.getElementById('ytar2e-toasts');
    if (!host) {
      host = createElement('div');
      host.id = 'ytar2e-toasts';
      host.style.cssText = 'position:fixed;inset:auto auto 16px 16px;display:flex;flex-direction:column;gap:8px;max-width:calc(100vw - 32px);z-index:110;pointer-events:none;max-height:min(30vh,320px);overflow-y:auto';
      document.body.appendChild(host);
    }
    const toast = createElement('div', 'ytar2e-toast');
    toast.style.position = 'static';
    toast.style.pointerEvents = 'auto';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.appendChild(createElement('span', 'ytar2e-toast-message', message));
    for (const action of actions) {
      const button = createElement('button', 'ytar2e-toast-action', action.label);
      button.type = 'button';
      button.addEventListener('click', async () => {
        toast.dataset.actionPending = 'true';
        try {
          const completed = await action.handler();
          if (completed !== false) toast.remove();
        } finally {
          delete toast.dataset.actionPending;
          trimToasts(host);
        }
      });
      toast.appendChild(button);
    }
    const dismiss = createElement('button', 'ytar2e-toast-dismiss', '閉じる');
    dismiss.type = 'button';
    dismiss.addEventListener('click', () => toast.remove());
    toast.appendChild(dismiss);
    host.appendChild(toast);
    trimToasts(host);
    if (!actions.length) setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 2600);
  }

function showUndoToast(message, onUndo) {
    if (state.pageCallFailed) { message += '（再計算を確認してください）'; state.pageCallFailed = false; }
    showToast(message, [{ label: '元に戻す', handler: onUndo }]);
  }
