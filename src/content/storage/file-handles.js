'use strict';


async function clearLegacyFileHandles() {
    if (typeof indexedDB === 'undefined') return;
    await new Promise(resolve => {
      const request = indexedDB.deleteDatabase(HANDLE_DB_NAME);
      request.onsuccess = request.onerror = request.onblocked = resolve;
    });
  }

async function saveFileHandle(kind, handle) {
    state.fileHandles[kind] = handle;
  }

async function deleteFileHandle(kind) {
    state.fileHandles[kind] = null;
    state.fileHandleNames[kind] = '';
  }

async function loadFileHandle() {
    return null;
  }

async function verifyFilePermission(handle, mode) {
    if (!handle || !handle.queryPermission || !handle.requestPermission) return false;
    const options = { mode };
    if ((await handle.queryPermission(options)) === 'granted') return true;
    return (await handle.requestPermission(options)) === 'granted';
  }
