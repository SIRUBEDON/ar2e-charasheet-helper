'use strict';

const documentKeys = new Map([
  ['ytar2e_equipment_document_v1', 'equipment'],
  ['ytar2e_skill_document_v1', 'skills'],
  ['ytar2e_item_document_v1', 'items']
]);
let writes = Promise.resolve();
const get = key => new Promise((resolve, reject) => chrome.storage.local.get(key, result => {
  if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
  else resolve(result[key]);
}));
const set = (key, value) => new Promise((resolve, reject) => chrome.storage.local.set({ [key]: value }, () => {
  if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
  else resolve();
}));
function content(document) {
  if (!document) return '';
  const copy = structuredClone(document);
  if (copy.meta) {
    delete copy.meta.writerId;
    delete copy.meta.revision;
    if (!Object.keys(copy.meta).length) delete copy.meta;
  }
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  return JSON.stringify(canonical(copy));
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'ytar2e:save-document') return false;
  const records = documentKeys.get(message.key);
  if (!records || message.document?.schemaVersion !== 2 || !Array.isArray(message.document[records])) {
    reply({ saved: false, error: '保存する文書の形式が正しくありません。' });
    return false;
  }
  writes = writes.then(async () => {
    const current = await get(message.key);
    const revision = Number(current?.meta?.revision) || 0;
    if (content(current) === content(message.document)) return { saved: true, revision };
    if (!message.force && revision !== message.expectedRevision) return { saved: false, conflict: true, revision };
    const next = structuredClone(message.document);
    next.meta = { ...next.meta, revision: revision + 1 };
    await set(message.key, next);
    return { saved: true, revision: revision + 1 };
  }).then(reply, error => reply({ saved: false, error: error.message }));
  return true;
});
