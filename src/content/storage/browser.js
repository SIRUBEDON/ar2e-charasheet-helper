'use strict';

const extensionContextId = typeof chrome !== 'undefined' ? chrome.runtime?.id : null;


function hasChromeStorage() {
    if (extensionContextId && (typeof chrome === 'undefined' || chrome.runtime?.id !== extensionContextId)) throw new Error('Extension context invalidated. ページを再読込してください。');
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  }

async function storageGet(key) {
    if (hasChromeStorage()) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.get(key, result => {
          const error = chrome.runtime && chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message || String(error)));
            return;
          }
          resolve(result ? result[key] : null);
        });
      });
    }
    try {
      const raw = localStorage.getItem(key);
      return Promise.resolve(raw ? JSON.parse(raw) : null);
    } catch (error) {
      return Promise.reject(error);
    }
  }

async function storageSet(key, value) {
    if (hasChromeStorage()) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.set({ [key]: value }, () => {
          const error = chrome.runtime && chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message || String(error)));
            return;
          }
          resolve();
        });
      });
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }

async function storageGetAll() {
    if (hasChromeStorage()) return new Promise((resolve, reject) => {
      chrome.storage.local.get(null, result => {
        if (chrome.runtime?.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(result || {});
      });
    });
    const result = {};
    for (let i = 0; i < (localStorage.length || 0); i++) {
      const key = localStorage.key(i);
      try { result[key] = JSON.parse(localStorage.getItem(key)); } catch (_) { /* Unrelated site data. */ }
    }
    return Promise.resolve(result);
  }

async function storageRemove(key) {
    if (hasChromeStorage()) return new Promise((resolve, reject) => chrome.storage.local.remove(key, () => {
      if (chrome.runtime?.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve();
    }));
    localStorage.removeItem(key);
    return Promise.resolve();
  }

async function storageUsage() {
    if (hasChromeStorage() && chrome.storage.local.getBytesInUse) {
      const used = await new Promise((resolve, reject) => chrome.storage.local.getBytesInUse(null, bytes => {
        if (chrome.runtime?.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(bytes);
      }));
      return `${used.toLocaleString()} bytes / ${chrome.storage.local.QUOTA_BYTES.toLocaleString()} bytes`;
    }
    return `${JSON.stringify(await storageGetAll()).length.toLocaleString()}文字（テスト保存領域）`;
  }
