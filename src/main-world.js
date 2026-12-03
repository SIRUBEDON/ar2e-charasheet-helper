(function () {
  'use strict';
  const allowed = new Set(["addLineItem", "addLineSkill", "addLineippanSkill", "addSkill", "cE", "calcBattle", "calcCash", "calcEffectExp", "calcLvUpSkills", "calcSkills", "calcWeight", "changeSkillLevel", "changeippanSkillLevel", "chgBattle", "chgItemInput", "chgItemName", "chgItemPrice", "chgItemWeight", "chgPrice", "chgWeight"]);
  document.addEventListener('ytar2e:call-page-function', event => {
    const detail = event?.detail || {};
    const name = String(detail.name || '');
    const args = Array.isArray(detail.args) ? detail.args : [];
    let success = false;
    if (allowed.has(name) && args.length <= 5 && args.every(arg => arg == null || ['string', 'number', 'boolean'].includes(typeof arg))) {
      try {
        if (typeof window[name] === 'function') { window[name](...args); success = true; }
      } catch (_) { /* Report failure to the isolated world without leaking page content. */ }
    }
    document.dispatchEvent(new CustomEvent('ytar2e:page-function-result', {
      detail: { requestId: String(detail.requestId || ''), success }
    }));
  });
})();
